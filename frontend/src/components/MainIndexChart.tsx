import React, { useMemo, useState } from 'react';
import { Cloud, Info } from 'lucide-react';
import { ANNOTATED_EVENTS, MONTHLY_SERIES, MonthlyRecord } from '../data/ttaData';
import { formatMonthFr, formatNumberFr } from '../utils/formatters';

interface MainIndexChartProps {
  onSelectMonth?: (ym: string) => void;
}

export const MainIndexChart: React.FC<MainIndexChartProps> = ({ onSelectMonth }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [activeEventYm, setActiveEventYm] = useState<string>('2025-07');

  const data = MONTHLY_SERIES;
  const width = 820;
  const height = 370;
  const pad = { top: 38, right: 24, bottom: 38, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMin = 75;
  const yMax = 128;

  const xForIdx = (i: number) => pad.left + (i / (data.length - 1)) * plotW;
  const yForVal = (v: number) => pad.top + ((yMax - v) / (yMax - yMin)) * plotH;

  const { iarPath, hcpPath, hcpLastIdx, nowcastStartX, cloudBands } = useMemo(() => {
    const iarPts: string[] = [];
    const hcpPts: string[] = [];
    let lastHcp = -1;
    let firstNowcast = -1;
    const clouds: { idx: number; record: MonthlyRecord }[] = [];

    data.forEach((d, i) => {
      const x = xForIdx(i);
      iarPts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)},${yForVal(d.iar).toFixed(1)}`);
      if (d.hcpGdp !== null) {
        hcpPts.push(`${hcpPts.length === 0 ? 'M' : 'L'} ${x.toFixed(1)},${yForVal(d.hcpGdp).toFixed(1)}`);
        lastHcp = i;
      } else if (firstNowcast === -1) {
        firstNowcast = i;
      }
      if (d.cloudCover) {
        clouds.push({ idx: i, record: d });
      }
    });

    return {
      iarPath: iarPts.join(' '),
      hcpPath: hcpPts.join(' '),
      hcpLastIdx: lastHcp,
      nowcastStartX: firstNowcast !== -1 ? xForIdx(firstNowcast - 0.5) : width - pad.right,
      cloudBands: clouds,
    };
  }, [data]);

  const activeIdx = hoverIdx !== null ? hoverIdx : data.length - 1;
  const activeRecord = data[activeIdx];
  const activeX = xForIdx(activeIdx);

  const selectedEvent =
    ANNOTATED_EVENTS.find((ev) => ev.ym === activeEventYm) ?? ANNOTATED_EVENTS[3];

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(pad.left, Math.min(width - pad.right, relX));
    const idx = Math.round(((clamped - pad.left) / plotW) * (data.length - 1));
    setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const yTicks = [80, 90, 100, 110, 120];
  const yearTicks = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

  return (
    <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6">
      {/* Header row with explicit legend */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-[#E2DDD2]">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-medium text-[#1A1917]">
            Indice d&apos;activité réelle (IAR-TTA) et PIB régional officiel
          </h2>
          <p className="text-xs text-[#5C5952] mt-1">
            Base 100 = moyenne 2019 · Série mensuelle corrigée des variations saisonnières
          </p>
        </div>

        {/* Clean editorial legend */}
        <div className="flex flex-wrap items-center gap-5 text-xs text-[#1A1917]">
          <div className="flex items-center gap-2">
            <span className="inline-block w-5 h-[2.5px] bg-[#0F5C5E]" aria-hidden="true" />
            <span className="font-medium">IAR-TTA (mensuel)</span>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="inline-block w-5 h-[2.5px] border-t-2 border-dashed border-[#B4690E]"
              aria-hidden="true"
            />
            <span className="font-medium">PIB régional HCP</span>
          </div>
          <div className="flex items-center gap-2 text-[#5C5952]">
            <span
              className="inline-block w-3.5 h-3.5 rounded-xs border border-[#C6BEB0]"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, #E7E1D6 0px, #E7E1D6 2px, transparent 2px, transparent 5px)',
              }}
              aria-hidden="true"
            />
            <span>Nébulosité élevée</span>
          </div>
        </div>
      </div>

      {/* Live readout bar for hovered or latest month */}
      <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-3 text-xs bg-[#FAF8F4] border border-[#EAE5DA] rounded-md px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="font-semibold text-[#1A1917] capitalize">
            {formatMonthFr(activeRecord.ym)}
          </span>
          <span className="text-[#8C877E]" aria-hidden="true">·</span>
          <span className="text-[#0F5C5E] font-medium">
            IAR-TTA : <strong className="font-mono">{formatNumberFr(activeRecord.iar)}</strong>
          </span>
          <span className="text-[#8C877E]" aria-hidden="true">·</span>
          <span className="text-[#B4690E] font-medium">
            PIB HCP :{' '}
            <strong className="font-mono">
              {activeRecord.hcpGdp !== null
                ? formatNumberFr(activeRecord.hcpGdp)
                : 'Non encore publié (Nowcast)'}
            </strong>
          </span>
        </div>

        {activeRecord.cloudCover ? (
          <div className="flex items-center gap-1.5 text-[#6E5636] font-medium">
            <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Couverture nuageuse {activeRecord.cloudCover.pct}&nbsp;% — interpolation Kalman/AIS</span>
          </div>
        ) : (
          <div className="text-[#5C5952] tabular-nums">
            Commerce {formatNumberFr(activeRecord.pillars.commerce)} · Industrie{' '}
            {formatNumberFr(activeRecord.pillars.industrie)} · Urbain{' '}
            {formatNumberFr(activeRecord.pillars.urbain)} · Agri{' '}
            {formatNumberFr(activeRecord.pillars.agriculture)}
          </div>
        )}
      </div>

      {/* Precision SVG Chart */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none overflow-visible"
          role="img"
          aria-label="Graphique comparant l'indice IAR-TTA et le PIB régional officiel HCP de janvier 2019 à octobre 2026"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => {
            if (onSelectMonth) onSelectMonth(activeRecord.ym);
          }}
        >
          <defs>
            <pattern
              id="cloud-hatch"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="6" stroke="#B7AEA0" strokeWidth="1.4" />
            </pattern>
            <linearGradient id="iar-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F5C5E" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#0F5C5E" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Nowcast Zone background */}
          <rect
            x={nowcastStartX}
            y={pad.top}
            width={width - pad.right - nowcastStartX}
            height={plotH}
            fill="#E6F1F1"
            opacity="0.55"
          />
          <line
            x1={nowcastStartX}
            y1={pad.top}
            x2={nowcastStartX}
            y2={pad.top + plotH}
            stroke="#0F5C5E"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.55"
          />
          <text
            x={nowcastStartX + 8}
            y={pad.top + 14}
            fill="#0F5C5E"
            fontSize="10.5"
            fontWeight="600"
          >
            Nowcast — HCP non encore publié
          </text>

          {/* Cloud-cover hatched vertical bands */}
          {cloudBands.map(({ idx, record }) => {
            const bandX = xForIdx(idx) - 5;
            return (
              <g key={record.ym}>
                <rect
                  x={bandX}
                  y={pad.top}
                  width={10}
                  height={plotH}
                  fill="url(#cloud-hatch)"
                  opacity="0.85"
                />
                <rect
                  x={bandX}
                  y={pad.top}
                  width={10}
                  height={plotH}
                  fill="transparent"
                  className="cursor-help"
                >
                  <title>{`${formatMonthFr(record.ym)} : ${record.cloudCover?.note}`}</title>
                </rect>
              </g>
            );
          })}

          {/* Horizontal Y gridlines */}
          {yTicks.map((tick) => {
            const y = yForVal(tick);
            const isBase = tick === 100;
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  stroke={isBase ? '#B8B1A4' : '#EDE8DF'}
                  strokeWidth={isBase ? '1.1' : '1'}
                  strokeDasharray={isBase ? '4 4' : undefined}
                />
                <text
                  x={pad.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#6B665E"
                  fontSize="10.5"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* X-axis Year Labels */}
          {yearTicks.map((yr) => {
            const idx = data.findIndex((d) => d.year === yr && d.month === 1);
            if (idx === -1) return null;
            const x = xForIdx(idx);
            return (
              <g key={yr}>
                <line
                  x1={x}
                  y1={pad.top + plotH}
                  x2={x}
                  y2={pad.top + plotH + 5}
                  stroke="#C9C2B5"
                />
                <text
                  x={x}
                  y={pad.top + plotH + 18}
                  textAnchor="middle"
                  fill="#5C5952"
                  fontSize="11"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {yr}
                </text>
              </g>
            );
          })}

          {/* Subtle area under IAR-TTA */}
          <path
            d={`${iarPath} L ${xForIdx(data.length - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L ${xForIdx(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`}
            fill="url(#iar-area)"
          />

          {/* Official HCP Regional GDP Curve (Ochre) */}
          <path
            d={hcpPath}
            fill="none"
            stroke="#B4690E"
            strokeWidth="2.2"
            strokeDasharray="6 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* End marker on HCP official series */}
          {hcpLastIdx >= 0 && (
            <g>
              <circle
                cx={xForIdx(hcpLastIdx)}
                cy={yForVal(data[hcpLastIdx].hcpGdp as number)}
                r="4"
                fill="#FAF8F4"
                stroke="#B4690E"
                strokeWidth="2"
              />
              <text
                x={xForIdx(hcpLastIdx) - 6}
                y={yForVal(data[hcpLastIdx].hcpGdp as number) + 16}
                textAnchor="end"
                fill="#B4690E"
                fontSize="10"
                fontWeight="600"
              >
                Dernier HCP (juin 2025)
              </text>
            </g>
          )}

          {/* Composite IAR-TTA Curve (Deep Teal) */}
          <path
            d={iarPath}
            fill="none"
            stroke="#0F5C5E"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Annotated Historical Event Markers */}
          {ANNOTATED_EVENTS.map((ev) => {
            const evIdx = data.findIndex((d) => d.ym === ev.ym);
            if (evIdx === -1) return null;
            const ex = xForIdx(evIdx);
            const ey = yForVal(data[evIdx].iar);
            const isSelected = activeEventYm === ev.ym;
            const labelY = ev.ym === '2020-04' ? ey + 26 : pad.top - 12;

            return (
              <g
                key={ev.ym}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveEventYm(ev.ym);
                }}
              >
                <line
                  x1={ex}
                  y1={ev.ym === '2020-04' ? ey + 6 : pad.top - 4}
                  x2={ex}
                  y2={ey}
                  stroke={isSelected ? '#0F5C5E' : '#8C877E'}
                  strokeWidth={isSelected ? '1.3' : '0.9'}
                  strokeDasharray="2 2"
                />
                <circle
                  cx={ex}
                  cy={ey}
                  r={isSelected ? 4.5 : 3.5}
                  fill={isSelected ? '#0F5C5E' : '#FAF8F4'}
                  stroke="#0F5C5E"
                  strokeWidth="1.6"
                />
                <text
                  x={ex}
                  y={labelY}
                  textAnchor="middle"
                  fill={isSelected ? '#0F5C5E' : '#5C5952'}
                  fontSize="10"
                  fontWeight={isSelected ? '700' : '500'}
                >
                  {ev.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Active / Hover Crosshair */}
          <line
            x1={activeX}
            y1={pad.top}
            x2={activeX}
            y2={pad.top + plotH}
            stroke="#1A1917"
            strokeWidth="1"
            opacity="0.3"
          />
          <circle
            cx={activeX}
            cy={yForVal(activeRecord.iar)}
            r="4.5"
            fill="#0F5C5E"
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
          {activeRecord.hcpGdp !== null && (
            <circle
              cx={activeX}
              cy={yForVal(activeRecord.hcpGdp)}
              r="4"
              fill="#B4690E"
              stroke="#FFFFFF"
              strokeWidth="1.6"
            />
          )}
        </svg>
      </div>

      {/* Annotated Event Story Strip */}
      <div className="mt-3 pt-3 border-t border-[#EAE5DA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#0F5C5E] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs leading-relaxed text-[#1A1917]">
            <span className="font-semibold">{selectedEvent.title}</span>
            <span className="text-[#8C877E] mx-1.5" aria-hidden="true">·</span>
            <span className="text-[#5C5952]">{selectedEvent.description}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {ANNOTATED_EVENTS.map((ev) => (
            <button
              key={ev.ym}
              type="button"
              onClick={() => setActiveEventYm(ev.ym)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeEventYm === ev.ym
                  ? 'bg-[#0F5C5E] text-white'
                  : 'bg-[#F2EFE8] text-[#5C5952] hover:text-[#1A1917]'
              }`}
            >
              {ev.shortLabel}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
