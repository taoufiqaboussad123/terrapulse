import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  MONTHLY_SERIES,
  PILLAR_LIST,
  PROVINCES,
  ProvinceId,
  getProvinceMonthlySeries,
  getProvinceValueAtMonth,
} from '../data/ttaData';
import {
  formatIntegerFr,
  formatMonthFr,
  formatNumberFr,
  formatPercentFr,
} from '../utils/formatters';
import { PROVINCE_SERVICES_DATA } from '../data/territorialServicesData';
import { showEconomicResearch } from '../presentation';

interface ProvinceViewProps {
  activeProvince: ProvinceId;
  onSelectProvince: (province: ProvinceId) => void;
  onOpenMap: () => void;
}

export const ProvinceView: React.FC<ProvinceViewProps> = ({
  activeProvince,
  onSelectProvince,
  onOpenMap,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const provMeta = PROVINCES.find((p) => p.id === activeProvince) ?? PROVINCES[0];
  const provServices = PROVINCE_SERVICES_DATA[provMeta.id];
  const series = useMemo(() => getProvinceMonthlySeries(activeProvince), [activeProvince]);

  const latest = series[series.length - 1];
  const prevYear = series[series.length - 13];
  const yoyLocal = ((latest.localIndex - prevYear.localIndex) / prevYear.localIndex) * 100;
  const spreadVsRegion = latest.localIndex - latest.regionalIndex;

  const dominantPillarMeta = PILLAR_LIST.find((p) => p.id === provMeta.dominantPillar)!;

  // All 8 provinces comparison for latest month
  const allProvincesLatest = useMemo(() => {
    const latestYm = MONTHLY_SERIES[MONTHLY_SERIES.length - 1].ym;
    return PROVINCES.map((p) => ({
      meta: p,
      ...getProvinceValueAtMonth(p.id, latestYm),
    })).sort((a, b) => b.localIndex - a.localIndex);
  }, []);

  // SVG chart dims
  const width = 760;
  const height = 290;
  const pad = { top: 28, right: 24, bottom: 34, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMin = 72;
  const yMax = 132;
  const xForIdx = (i: number) => pad.left + (i / (series.length - 1)) * plotW;
  const yForVal = (v: number) => pad.top + ((yMax - v) / (yMax - yMin)) * plotH;

  const { localPath, regionPath } = useMemo(() => {
    const lp = series
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xForIdx(i).toFixed(1)},${yForVal(s.localIndex).toFixed(1)}`)
      .join(' ');
    const rp = series
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${xForIdx(i).toFixed(1)},${yForVal(s.regionalIndex).toFixed(1)}`)
      .join(' ');
    return { localPath: lp, regionPath: rp };
  }, [series]);

  const activeIdx = hoverIdx !== null ? hoverIdx : series.length - 1;
  const activePoint = series[activeIdx];

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(pad.left, Math.min(width - pad.right, relX));
    const idx = Math.round(((clamped - pad.left) / plotW) * (series.length - 1));
    setHoverIdx(Math.max(0, Math.min(series.length - 1, idx)));
  };

  const yearTicks = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {/* Province Selector & Analytical Question */}
      <section className="space-y-5 pb-6 border-b border-[#E2DDD2]">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-lg w-fit">
          {PROVINCES.map((p) => {
            const active = p.id === activeProvince;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProvince(p.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#0F5C5E] shadow-xs border border-[#E2DDD2]'
                    : 'text-[#5C5952] hover:text-[#1A1917]'
                }`}
              >
                {p.name}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs text-[#5C5952] font-medium">
              Fiche territoriale · Chef-lieu {provMeta.capital} ·{' '}
              <span className="tabular-nums">{formatIntegerFr(provMeta.population2024)} habitants (RGPH 2024)</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium text-[#1A1917]">
              {provMeta.name}
            </h1>
            {showEconomicResearch && (
              <p className="text-sm text-[#5C5952] max-w-2xl leading-relaxed">
                {provMeta.economicProfile}
              </p>
            )}
          </div>

          {showEconomicResearch && (
            <div className="lg:col-span-5 flex flex-wrap lg:justify-end gap-6 sm:gap-8">
              <div>
                <div className="text-xs text-[#5C5952]">Indice local (oct. 2026)</div>
                <div className="font-mono text-3xl sm:text-4xl font-medium text-[#0F5C5E] tabular-nums mt-0.5">
                  {formatNumberFr(latest.localIndex)}
                </div>
                <div className="text-xs text-[#0F5C5E] font-mono tabular-nums mt-0.5">
                  {formatPercentFr(yoyLocal)} sur un an
                </div>
              </div>

              <div className="border-l border-[#E2DDD2] pl-6">
                <div className="text-xs text-[#5C5952]">Écart à la moyenne TTA</div>
                <div
                  className={`font-mono text-2xl font-medium tabular-nums mt-1 ${
                    spreadVsRegion >= 0 ? 'text-[#0F5C5E]' : 'text-[#B4690E]'
                  }`}
                >
                  {spreadVsRegion >= 0 ? '+' : ''}
                  {formatNumberFr(spreadVsRegion)} pts
                </div>
                <div className="text-xs text-[#5C5952] mt-0.5">
                  Moyenne TTA : {formatNumberFr(latest.regionalIndex)}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {showEconomicResearch && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-8 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#EAE5DA]">
              <div>
                <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                  Trajectoire locale comparée à la moyenne régionale
                </h2>
                <p className="text-xs text-[#5C5952] mt-0.5">
                  Base 100 = moyenne 2019 · Permet de situer chaque province hors du seul pôle tangérois
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-[#0F5C5E]">
                  <span className="w-4 h-[2.5px] bg-[#0F5C5E]" />
                  {provMeta.name}
                </span>
                <span className="inline-flex items-center gap-2 font-medium text-[#5C5952]">
                  <span className="w-4 h-[2px] border-t-2 border-dashed border-[#8C877E]" />
                  Moyenne TTA (IAR-TTA)
                </span>
              </div>
            </div>

            <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-3 text-xs bg-[#FAF8F4] border border-[#EAE5DA] rounded-md px-3.5 py-2 tabular-nums">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold text-[#1A1917] capitalize">
                  {formatMonthFr(activePoint.ym)}
                </span>
                <span className="text-[#8C877E]">·</span>
                <span className="text-[#0F5C5E] font-medium">
                  {provMeta.name} :{' '}
                  <strong className="font-mono">{formatNumberFr(activePoint.localIndex)}</strong>
                </span>
                <span className="text-[#8C877E]">·</span>
                <span className="text-[#5C5952]">
                  Moyenne TTA :{' '}
                  <strong className="font-mono">{formatNumberFr(activePoint.regionalIndex)}</strong>
                </span>
              </div>
              <span className="text-[#5C5952]">
                Écart :{' '}
                <strong className="font-mono text-[#1A1917]">
                  {activePoint.localIndex - activePoint.regionalIndex >= 0 ? '+' : ''}
                  {formatNumberFr(activePoint.localIndex - activePoint.regionalIndex)} pts
                </strong>
              </span>
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label={`Évolution de la province ${provMeta.name} comparée à la moyenne régionale`}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverIdx(null)}
            >
              {[80, 90, 100, 110, 120, 130].map((tick) => {
                const y = yForVal(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke={tick === 100 ? '#B8B1A4' : '#EDE8DF'}
                      strokeDasharray={tick === 100 ? '4 4' : undefined}
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#6B665E"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {yearTicks.map((yr) => {
                const idx = series.findIndex((s) => s.ym === `${yr}-01`);
                if (idx === -1) return null;
                return (
                  <text
                    key={yr}
                    x={xForIdx(idx)}
                    y={pad.top + plotH + 18}
                    textAnchor="middle"
                    fill="#5C5952"
                    fontSize="10.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {yr}
                  </text>
                );
              })}

              <path
                d={regionPath}
                fill="none"
                stroke="#8C877E"
                strokeWidth="1.8"
                strokeDasharray="5 3"
              />
              <path
                d={localPath}
                fill="none"
                stroke="#0F5C5E"
                strokeWidth="2.6"
                strokeLinecap="round"
              />

              <line
                x1={xForIdx(activeIdx)}
                y1={pad.top}
                x2={xForIdx(activeIdx)}
                y2={pad.top + plotH}
                stroke="#1A1917"
                strokeWidth="1"
                opacity="0.25"
              />
              <circle
                cx={xForIdx(activeIdx)}
                cy={yForVal(activePoint.regionalIndex)}
                r="3.5"
                fill="#8C877E"
                stroke="#FFFFFF"
                strokeWidth="1.5"
              />
              <circle
                cx={xForIdx(activeIdx)}
                cy={yForVal(activePoint.localIndex)}
                r="4.5"
                fill="#0F5C5E"
                stroke="#FFFFFF"
                strokeWidth="1.6"
              />
            </svg>
          </div>

          {/* Right Summary: Dominant Pillar & Local Context */}
          <aside className="lg:col-span-4 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#EAE5DA]">
                <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                  Structure économique locale
                </h2>
                <p className="text-xs text-[#5C5952] mt-0.5">
                  Pilier dominant : <strong className="text-[#0F5C5E]">{dominantPillarMeta.name}</strong>
                </p>
              </div>

              <div className="space-y-3">
                {PILLAR_LIST.map((p) => {
                  const pct = Math.round(provMeta.weights[p.id] * 100);
                  const isDom = p.id === provMeta.dominantPillar;
                  return (
                    <div key={p.id} className="space-y-1">
                      <div className="flex justify-between text-xs tabular-nums">
                        <span className={isDom ? 'font-semibold text-[#0F5C5E]' : 'text-[#5C5952]'}>
                          {p.name}
                        </span>
                        <span className="font-mono text-[#1A1917]">{pct}&nbsp;%</span>
                      </div>
                      <div className="h-2 bg-[#F2EFE8] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${isDom ? 'bg-[#0F5C5E]' : 'bg-[#A6A095]'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-3.5 space-y-1.5">
                <div className="text-xs text-[#5C5952]">{provMeta.waterOrInfraMetricLabel}</div>
                <div className="font-mono text-base font-medium text-[#1A1917] tabular-nums">
                  {provMeta.waterOrInfraMetricValue}
                </div>
                <p className="text-xs text-[#5C5952] leading-relaxed pt-1">
                  {provMeta.keyDriverNote}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenMap}
              className="w-full py-2.5 px-4 text-xs font-medium bg-[#0F5C5E] hover:bg-[#0B4648] text-white rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Voir sur la carte satellitaire</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </aside>
        </section>

      )}

      {/* Population, Santé, Éducation & Bâtiments: Observed vs Modelled */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Données observées / recensées */}
        <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-[#EAE5DA]">
            <div className="text-xs font-medium text-[#0F5C5E]">
              Données observées et recensements officiels
            </div>
            <h2 className="font-serif text-lg font-medium text-[#1A1917] mt-0.5">
              Démographie, réseaux recensés et empreintes bâties
            </h2>
          </div>

          <div className="divide-y divide-[#EAE5DA] text-xs sm:text-sm tabular-nums">
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Recensement RGPH 2014 → 2024</span>
              <span className="font-mono font-medium text-[#1A1917]">
                {formatIntegerFr(provServices.population.rgph2014)} →{' '}
                {formatIntegerFr(provServices.population.rgph2024)} hab.
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Ménages &amp; part urbaine (RGPH 2024)</span>
              <span className="font-mono text-[#1A1917]">
                {formatIntegerFr(provServices.population.households2024)} ménages ·{' '}
                {formatNumberFr(provServices.population.urbanShare2024Pct)}&nbsp;% urbain
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Accès eau potable / assainissement</span>
              <span className="font-mono text-[#1A1917]">
                {formatNumberFr(provServices.population.pipedWaterAccessPct)}&nbsp;% /{' '}
                {formatNumberFr(provServices.population.sanitationAccessPct)}&nbsp;%
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Registre Santé (Ministère de la Santé)</span>
              <span className="font-mono text-[#1A1917]">
                {provServices.sante.hospitalsCount} hôpitaux ·{' '}
                {provServices.sante.registryFacilitiesCount} établissements
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Registre scolaire (Public / Privé)</span>
              <span className="font-mono text-[#1A1917]">
                {provServices.education.publicCount} pub. · {provServices.education.privateCount} priv. (
                {provServices.education.unlocalizedCount} sans GPS)
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Empreintes Overture Maps (bâtiments / POI)</span>
              <span className="font-mono font-medium text-[#1A1917]">
                {formatIntegerFr(provServices.batiments.overtureBuildings)} bât. ·{' '}
                {formatIntegerFr(provServices.batiments.overturePois)} lieux
              </span>
            </div>
          </div>
        </div>

        {/* Right: Estimations spatiales & scénarios modélisés */}
        <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-[#EAE5DA]">
            <div className="text-xs font-medium text-[#B4690E]">
              Estimations spatiales et scénarios modélisés
            </div>
            <h2 className="font-serif text-lg font-medium text-[#1A1917] mt-0.5">
              Grilles 1 km, temps d&apos;accès et trajectoire d&apos;expansion
            </h2>
          </div>

          <div className="divide-y divide-[#EAE5DA] text-xs sm:text-sm tabular-nums">
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Estimation WorldPop 2025 (grille 1 km)</span>
              <span className="font-mono font-medium text-[#1A1917]">
                {formatIntegerFr(provServices.population.worldPop2025)} hab.
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Population hors seuil d&apos;accès 30 min</span>
              <span className="font-mono font-medium text-[#B4690E]">
                {formatNumberFr(provServices.population.beyond30MinServicePct)}&nbsp;% estimée
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Temps d&apos;accès modélisé (soins prim. / hôp.)</span>
              <span className="font-mono text-[#1A1917]">
                {provServices.sante.medianTravelPrimaryMin} min /{' '}
                {provServices.sante.medianTravelHospitalMin} min
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Sites hospitaliers candidats proposés</span>
              <span className="font-mono text-[#B4690E]">
                {provServices.sante.candidateHospitalsCount} site(s) · couverture actuelle{' '}
                {formatNumberFr(provServices.sante.catchmentCoveragePct)}&nbsp;%
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Accès pédestre modélisé aux écoles</span>
              <span className="font-mono text-[#1A1917]">
                {provServices.education.medianWalkAccessMin} min médiane ({provServices.education.sharedSiteListings} sites partagés)
              </span>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <span className="text-[#5C5952]">Expansion GHSL (2015–2025 vs Scénario 2035)</span>
              <span className="font-mono font-medium text-[#0F5C5E]">
                +{formatNumberFr(provServices.batiments.ghslBuiltGrowth2015_2025Pct)}&nbsp;% obs. · +
                {formatNumberFr(provServices.batiments.futureScenario2035Pct)}&nbsp;% scénario
              </span>
            </div>
          </div>
          <p className="text-xs text-[#5C5952] pt-1">
            Direction principale d&apos;extension :{' '}
            <strong className="text-[#1A1917]">{provServices.batiments.growthDirection}</strong>
          </p>
        </div>
      </section>

      {showEconomicResearch && (
        <section className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-[#EAE5DA]">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                La croissance se concentre-t-elle uniquement à Tanger ?
              </h2>
              <p className="text-xs text-[#5C5952] mt-0.5">
                Comparatif synthétique des 8 provinces en octobre 2026 — cliquez sur une ligne pour basculer
              </p>
            </div>
            <span className="text-xs font-medium text-[#0F5C5E]">
              6 provinces sur 8 en croissance annuelle positive
            </span>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#E2DDD2] text-xs text-[#5C5952]">
                  <th className="py-2.5 pr-4 font-medium">Province</th>
                  <th className="py-2.5 px-4 font-medium">Pilier dominant</th>
                  <th className="py-2.5 px-4 font-medium text-right">Population (2024)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Indice oct. 2026</th>
                  <th className="py-2.5 px-4 font-medium text-right">Glissement 1 an</th>
                  <th className="py-2.5 pl-4 font-medium text-right">Écart moyenne TTA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DA]">
                {allProvincesLatest.map((row) => {
                  const isSelected = row.meta.id === activeProvince;
                  const dom = PILLAR_LIST.find((p) => p.id === row.meta.dominantPillar)!;
                  const gap = row.localIndex - row.regionalIndex;
                  return (
                    <tr
                      key={row.meta.id}
                      onClick={() => onSelectProvince(row.meta.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#E6F1F1]/60' : 'hover:bg-[#FAF8F4]'
                      }`}
                    >
                      <td className="py-3 pr-4 font-medium text-[#1A1917]">
                        {row.meta.name}
                      </td>
                      <td className="py-3 px-4 text-[#5C5952]">{dom.name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#5C5952]">
                        {formatIntegerFr(row.meta.population2024)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#1A1917]">
                        {formatNumberFr(row.localIndex)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                          row.yoyPct >= 0 ? 'text-[#0F5C5E]' : 'text-[#B4690E]'
                        }`}
                      >
                        {formatPercentFr(row.yoyPct)}
                      </td>
                      <td className="py-3 pl-4 text-right font-mono tabular-nums text-[#5C5952]">
                        {gap >= 0 ? '+' : ''}
                        {formatNumberFr(gap)} pts
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
};
