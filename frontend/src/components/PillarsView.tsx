import React, { useMemo, useState } from 'react';
import { ArrowRight, Cloud } from 'lucide-react';
import {
  MONTHLY_SERIES,
  PILLAR_LIST,
  PROVINCES,
  PillarId,
  ProvinceId,
  getProvinceValueAtMonth,
} from '../data/ttaData';
import {
  formatIntegerFr,
  formatMonthFr,
  formatNumberFr,
  formatPercentFr,
} from '../utils/formatters';
import { PROVINCE_SERVICES_DATA } from '../data/territorialServicesData';
import { WaMvpPillarSection } from './WaMvpPillarSection';

interface PillarsViewProps {
  activePillar: PillarId;
  onSelectPillar: (pillar: PillarId) => void;
}

export const PillarsView: React.FC<PillarsViewProps> = ({
  activePillar,
  onSelectPillar,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const pillarMeta = PILLAR_LIST.find((p) => p.id === activePillar) ?? PILLAR_LIST[0];

  const data = MONTHLY_SERIES;
  const latest = data[data.length - 1];
  const prevYear = data[data.length - 13];

  const latestVal = latest.pillars[activePillar];
  const yoyPct = ((latestVal - prevYear.pillars[activePillar]) / prevYear.pillars[activePillar]) * 100;

  // Chart geometry
  const width = 760;
  const height = 290;
  const pad = { top: 28, right: 56, bottom: 34, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { pillarMin, pillarMax, driverMin, driverMax, pillarPath, driverPath } = useMemo(() => {
    const pVals = data.map((d) => d.pillars[activePillar]);
    const dVals = data.map((d) => d.drivers[pillarMeta.driverKey]);

    const pMin = Math.floor(Math.min(...pVals) / 5) * 5 - 3;
    const pMax = Math.ceil(Math.max(...pVals) / 5) * 5 + 3;
    const dMin = Math.min(...dVals) * 0.92;
    const dMax = Math.max(...dVals) * 1.06;

    const xFor = (i: number) => pad.left + (i / (data.length - 1)) * plotW;
    const yForP = (v: number) => pad.top + ((pMax - v) / Math.max(1, pMax - pMin)) * plotH;
    const yForD = (v: number) => pad.top + ((dMax - v) / Math.max(0.01, dMax - dMin)) * plotH;

    const pPath = pVals
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)},${yForP(v).toFixed(1)}`)
      .join(' ');
    const dPath = dVals
      .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)},${yForD(v).toFixed(1)}`)
      .join(' ');

    return {
      pillarMin: pMin,
      pillarMax: pMax,
      driverMin: dMin,
      driverMax: dMax,
      pillarPath: pPath,
      driverPath: dPath,
    };
  }, [data, activePillar, pillarMeta.driverKey]);

  const xForIdx = (i: number) => pad.left + (i / (data.length - 1)) * plotW;
  const yForPillar = (v: number) =>
    pad.top + ((pillarMax - v) / Math.max(1, pillarMax - pillarMin)) * plotH;
  const yForDriver = (v: number) =>
    pad.top + ((driverMax - v) / Math.max(0.01, driverMax - driverMin)) * plotH;

  const activeIdx = hoverIdx !== null ? hoverIdx : data.length - 1;
  const activeRecord = data[activeIdx];
  const activeVal = activeRecord.pillars[activePillar];
  const activeDriver = activeRecord.drivers[pillarMeta.driverKey];

  // Province ranking for this specific pillar
  const provinceRanking = useMemo(() => {
    return PROVINCES.map((prov) => {
      const latestStat = getProvinceValueAtMonth(prov.id, latest.ym);
      // Compute pillar-weighted local momentum
      const exposurePct = Math.round(prov.weights[activePillar] * 100);
      const pillarScore =
        latestVal +
        prov.structuralAlpha * 80 +
        (activePillar === 'agriculture' ? -prov.droughtSensitivity * 2.4 : 0) +
        (activePillar === 'commerce' ? prov.maritimeSensitivity * 4.5 : 0);
      return {
        meta: prov,
        pillarScore: Number(pillarScore.toFixed(1)),
        exposurePct,
        overallYoy: latestStat.yoyPct,
      };
    }).sort((a, b) => b.exposurePct - a.exposurePct || b.pillarScore - a.pillarScore);
  }, [activePillar, latest.ym, latestVal]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(pad.left, Math.min(width - pad.right, relX));
    const idx = Math.round(((clamped - pad.left) / plotW) * (data.length - 1));
    setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const yearTicks = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-8">
      {/* Header & Pillar Tabs */}
      <section className="space-y-5 pb-6 border-b border-[#E2DDD2]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[#5C5952] font-medium">
              Analyse sectorielle · 4 piliers de l&apos;IAR-TTA · Pondération composite
            </div>
            <h1 className="font-serif text-3xl font-medium text-[#1A1917] mt-1">
              {pillarMeta.name}
            </h1>
            <p className="text-sm text-[#5C5952] mt-1.5 max-w-2xl">
              {pillarMeta.headlineSentence}
            </p>
          </div>

          <div className="flex items-baseline gap-6 shrink-0">
            <div>
              <div className="text-xs text-[#5C5952]">Indice du pilier (oct. 2026)</div>
              <div className="font-mono text-3xl font-medium text-[#0F5C5E] tabular-nums mt-0.5">
                {formatNumberFr(latestVal)}
              </div>
            </div>
            <div className="border-l border-[#E2DDD2] pl-5">
              <div className="text-xs text-[#5C5952]">Sur un an</div>
              <div
                className={`font-mono text-xl font-medium tabular-nums mt-1 ${
                  yoyPct >= 0 ? 'text-[#0F5C5E]' : 'text-[#B4690E]'
                }`}
              >
                {formatPercentFr(yoyPct)}
              </div>
            </div>
          </div>
        </div>

        {/* 4 Consistent Pillar Tabs */}
        <div
          role="tablist"
          aria-label="Choisir un pilier sectoriel"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-lg w-fit"
        >
          {PILLAR_LIST.map((p) => {
            const active = p.id === activePillar;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPillar(p.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white text-[#0F5C5E] shadow-xs border border-[#E2DDD2]'
                    : 'text-[#5C5952] hover:text-[#1A1917]'
                }`}
              >
                {p.name} ({Math.round(p.weight * 100)}&nbsp;%)
              </button>
            );
          })}
        </div>
      </section>

      {/* Part 1 & Part 3 Split: Signal over time + Provincial ranking */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Signal Chart */}
        <div className="lg:col-span-8 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[#EAE5DA]">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                1. Signal du pilier et grandeur physique motrice
              </h2>
              <p className="text-xs text-[#5C5952] mt-0.5">
                Comparaison mensuelle (janvier 2019 – octobre 2026)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#0F5C5E]">
                <span className="w-4 h-[2.5px] bg-[#0F5C5E]" />
                Indice {pillarMeta.shortName}
              </span>
              <span className="inline-flex items-center gap-2 font-medium text-[#B4690E]">
                <span className="w-4 h-[2px] border-t-2 border-dashed border-[#B4690E]" />
                {pillarMeta.driverLabel}
              </span>
            </div>
          </div>

          {/* Readout bar */}
          <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-3 text-xs bg-[#FAF8F4] border border-[#EAE5DA] rounded-md px-3.5 py-2 tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-[#1A1917] capitalize">
                {formatMonthFr(activeRecord.ym)}
              </span>
              <span className="text-[#8C877E]">·</span>
              <span className="text-[#0F5C5E] font-medium">
                Indice : <strong className="font-mono">{formatNumberFr(activeVal)}</strong>
              </span>
              <span className="text-[#8C877E]">·</span>
              <span className="text-[#B4690E] font-medium">
                Signal brut :{' '}
                <strong className="font-mono">
                  {formatNumberFr(activeDriver, pillarMeta.driverKey === 'ndviLoukkos' ? 2 : 1)}
                </strong>{' '}
                {pillarMeta.driverUnit}
              </span>
            </div>
            {activeRecord.cloudCover && (
              <div className="flex items-center gap-1.5 text-[#6E5636]">
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Couverture nuageuse {activeRecord.cloudCover.pct}&nbsp;%</span>
              </div>
            )}
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none overflow-visible"
            role="img"
            aria-label={`Évolution du pilier ${pillarMeta.name} et de son signal physique`}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <pattern
                id="pillar-cloud-hatch"
                width="6"
                height="6"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <line x1="0" y1="0" x2="0" y2="6" stroke="#B7AEA0" strokeWidth="1.2" />
              </pattern>
            </defs>

            {/* Cloud cover bands */}
            {data.map((d, idx) =>
              d.cloudCover ? (
                <rect
                  key={d.ym}
                  x={xForIdx(idx) - 4}
                  y={pad.top}
                  width={8}
                  height={plotH}
                  fill="url(#pillar-cloud-hatch)"
                  opacity="0.8"
                >
                  <title>{`${formatMonthFr(d.ym)} : ${d.cloudCover.note}`}</title>
                </rect>
              ) : null
            )}

            {/* Gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
              const val = pillarMin + frac * (pillarMax - pillarMin);
              const dVal = driverMin + frac * (driverMax - driverMin);
              const y = yForPillar(val);
              return (
                <g key={idx}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke="#EDE8DF"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fill="#0F5C5E"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {Math.round(val)}
                  </text>
                  <text
                    x={width - pad.right + 8}
                    y={y + 3.5}
                    textAnchor="start"
                    fill="#B4690E"
                    fontSize="10"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {pillarMeta.driverKey === 'ndviLoukkos'
                      ? formatNumberFr(dVal, 2)
                      : Math.round(dVal)}
                  </text>
                </g>
              );
            })}

            {/* Year ticks */}
            {yearTicks.map((yr) => {
              const idx = data.findIndex((d) => d.year === yr && d.month === 1);
              if (idx === -1) return null;
              const x = xForIdx(idx);
              return (
                <text
                  key={yr}
                  x={x}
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

            {/* Driver dashed line */}
            <path
              d={driverPath}
              fill="none"
              stroke="#B4690E"
              strokeWidth="1.8"
              strokeDasharray="4 3"
              opacity="0.88"
            />

            {/* Pillar index solid line */}
            <path
              d={pillarPath}
              fill="none"
              stroke="#0F5C5E"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Active crosshair */}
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
              cy={yForPillar(activeVal)}
              r="4.2"
              fill="#0F5C5E"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
            <circle
              cx={xForIdx(activeIdx)}
              cy={yForDriver(activeDriver)}
              r="3.8"
              fill="#B4690E"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* Province Ranking for this Pillar */}
        <aside className="lg:col-span-4 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <h2 className="font-serif text-lg font-medium text-[#1A1917] pb-3 border-b border-[#EAE5DA]">
              3. Classement des provinces
            </h2>
            <p className="text-xs text-[#5C5952] mt-2 mb-4">
              Poids sectoriel dans l&apos;économie locale et niveau d&apos;activité du pilier.
            </p>

            <div className="space-y-3">
              {provinceRanking.map((row, idx) => (
                <div
                  key={row.meta.id}

                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[#1A1917] group-hover:text-[#0F5C5E] transition-colors">
                      {idx + 1}. {row.meta.name}
                    </span>
                    <span className="font-mono text-[#5C5952] tabular-nums">
                      Poids {row.exposurePct}&nbsp;% · Indice {formatNumberFr(row.pillarScore)}
                    </span>
                  </div>
                  <div className="h-2 bg-[#F2EFE8] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F5C5E] rounded-full transition-all duration-200 group-hover:bg-[#0B4648]"
                      style={{ width: `${Math.min(100, row.exposurePct * 1.65)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-[#EAE5DA] text-xs text-[#5C5952] flex items-center justify-between">
            <span>Cliquez sur une province pour ouvrir sa fiche</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#0F5C5E]" aria-hidden="true" />
          </div>
        </aside>
      </section>

      {/* Part 2: Driving Sources & Complementary Datasets */}
      <section className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
        <div className="pb-4 border-b border-[#EAE5DA]">
          <h2 className="font-serif text-lg font-medium text-[#1A1917]">
            2. Sources motrices et jeux de données mobilisés
          </h2>
          <p className="text-xs text-[#5C5952] mt-0.5">
            Intégration directe des flux satellitaires mensuels et des séries de corroboration régionale
          </p>
        </div>

        <div className="divide-y divide-[#EAE5DA]">
          {pillarMeta.complementaryDatasets.map((ds) => (
            <div
              key={ds.name}
              className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-6 items-baseline"
            >
              <div className="sm:col-span-4 text-sm font-medium text-[#1A1917]">
                {ds.name}
              </div>
              <div className="sm:col-span-6 text-xs sm:text-sm text-[#5C5952]">
                {ds.role}
              </div>
              <div className="sm:col-span-2 sm:text-right font-mono text-xs text-[#0F5C5E] tabular-nums">
                {ds.cadence}
              </div>
            </div>
          ))}
        </div>
      </section>

      {activePillar === 'urbain' && (
        <section className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-[#EAE5DA]">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#1A1917]">
                Démographie, accès aux services et morphologie du bâti
              </h2>
              <p className="text-xs text-[#5C5952] mt-0.5">
                Distinction stricte entre comptages officiels / empreintes observées et estimations spatiales modélisées
              </p>
            </div>
            <span className="text-xs text-[#0F5C5E] font-medium">
              770 000 empreintes Overture · 16 000 POI
            </span>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E2DDD2] text-[#5C5952]">
                  <th className="py-2.5 pr-3 font-medium">Province</th>
                  <th className="py-2.5 px-3 font-medium text-right">RGPH 2024 (recensé)</th>
                  <th className="py-2.5 px-3 font-medium text-right">WorldPop 2025 (estimé)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Eau courante</th>
                  <th className="py-2.5 px-3 font-medium text-right">Trajet hôpital (modèle)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Accès école à pied</th>
                  <th className="py-2.5 px-3 font-medium text-right">Bâtiments Overture</th>
                  <th className="py-2.5 pl-3 font-medium text-right">GHSL / Scénario 2035</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE5DA]">
                {PROVINCES.map((p) => {
                  const s = PROVINCE_SERVICES_DATA[p.id];
                  return (
                    <tr
                      key={p.id}
                      className=""
                    >
                      <td className="py-3 pr-3 font-medium text-[#1A1917]">{p.name}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1A1917]">
                        {formatIntegerFr(s.population.rgph2024)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5C5952]">
                        {formatIntegerFr(s.population.worldPop2025)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5C5952]">
                        {formatNumberFr(s.population.pipedWaterAccessPct)}&nbsp;%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#B4690E]">
                        {s.sante.medianTravelHospitalMin} min
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5C5952]">
                        {s.education.medianWalkAccessMin} min
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1A1917]">
                        {formatIntegerFr(s.batiments.overtureBuildings)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums text-[#0F5C5E]">
                        +{formatNumberFr(s.batiments.ghslBuiltGrowth2015_2025Pct)}&nbsp;% / +
                        {formatNumberFr(s.batiments.futureScenario2035Pct)}&nbsp;%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {activePillar === 'agriculture' && <WaMvpPillarSection />}
    </main>
  );
};
