import React from 'react';
import { AlertTriangle, CloudRain } from 'lucide-react';
import {
  formatMonthFr,
  formatNumberFr,
  formatPercentFr,
  formatSignedNumberFr,
} from '../utils/formatters';
import type {
  ChirpsMonthlyResponse,
  ChirpsSeriesPoint,
  ChirpsSeriesResponse,
  ChirpsTerritoryRow,
} from './useChirpsMapData';

interface ChirpsSidePanelProps {
  provinceName: string;
  monthRow: ChirpsTerritoryRow | undefined;
  monthlyData: ChirpsMonthlyResponse | null;
  monthlyStatus: 'idle' | 'loading' | 'ready' | 'error';
  seriesData: ChirpsSeriesResponse | null;
  seriesStatus: 'idle' | 'loading' | 'ready' | 'error';
  selectedPeriod: string | null;
  onSelectPeriod: (periodMonth: string) => void;
}

function ChirpsSparkline({
  points,
  selectedPeriod,
  onSelectPeriod,
}: {
  points: ChirpsSeriesPoint[];
  selectedPeriod: string | null;
  onSelectPeriod: (periodMonth: string) => void;
}) {
  if (points.length === 0) return null;

  // Show recent 15 years (180 months) for readability while keeping full range clickable.
  const recent = points.slice(-180);
  const width = 320;
  const height = 92;
  const padX = 6;
  const padY = 8;
  const maxRain = Math.max(
    50,
    ...recent.map((p) => p.rainfall_mm ?? 0)
  );
  const barW = Math.max(1.2, (width - padX * 2) / Math.max(1, recent.length));

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-[#9AA5B4]">
        <span>Historique mensuel (15 dernières années)</span>
        <span className="font-mono tabular-nums">Pic {formatNumberFr(maxRain, 0)} mm</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 rounded-md bg-[#05090E] border border-white/10"
        role="img"
        aria-label="Historique mensuel des précipitations CHIRPS"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#1E293B"
          strokeWidth="1"
        />
        {recent.map((p, idx) => {
          const val = p.rainfall_mm ?? 0;
          const barH = (val / maxRain) * (height - padY * 2);
          const x = padX + idx * barW;
          const y = height - padY - barH;
          const isSelected = p.period_month === selectedPeriod;
          return (
            <rect
              key={p.period_month}
              x={x}
              y={y}
              width={Math.max(0.9, barW - 0.3)}
              height={Math.max(1, barH)}
              fill={isSelected ? '#FBBF24' : '#38BDF8'}
              opacity={isSelected ? 1 : 0.72}
              className="cursor-pointer"
              onClick={() => onSelectPeriod(p.period_month)}
            >
              <title>{`${formatMonthFr(p.period_month, true)} : ${formatNumberFr(val, 1)} mm`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="flex items-center justify-between text-[10px] text-[#64748B]">
        <span>{formatMonthFr(recent[0].period_month, true)}</span>
        <span>Barres cliquables</span>
        <span>{formatMonthFr(recent[recent.length - 1].period_month, true)}</span>
      </div>
    </div>
  );
}

export const ChirpsSidePanel: React.FC<ChirpsSidePanelProps> = ({
  provinceName,
  monthRow,
  monthlyData,
  monthlyStatus,
  seriesData,
  seriesStatus,
  selectedPeriod,
  onSelectPeriod,
}) => {
  if (!monthRow && monthlyStatus === 'error') {
    return (
      <div className="bg-[#070C12] border border-amber-500/30 rounded-lg p-3.5 text-xs text-[#FBBF24] space-y-1.5">
        <div className="flex items-center gap-1.5 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Données CHIRPS indisponibles</span>
        </div>
        <p className="text-[#CBD5E1] leading-relaxed">
          Impossible de joindre <code>/api/chirps/monthly</code> pour {provinceName}.
        </p>
      </div>
    );
  }

  if (!monthRow || !monthlyData) {
    return (
      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 text-xs text-[#9AA5B4]">
        Chargement des cumuls CHIRPS v3 pour {provinceName}…
      </div>
    );
  }

  const rain = monthRow.rainfall_mm;
  const anomaly = monthRow.anomaly_pct;
  const spi3 = monthRow.spi_3;

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-2 gap-4 pb-4 border-b border-white/10">
        <div>
          <div className="text-[#9AA5B4]">
            Cumul mensuel ({formatMonthFr(monthlyData.period_month, true)})
          </div>
          <div className="font-mono text-2xl font-medium text-[#38BDF8] mt-1 tabular-nums flex items-baseline gap-1">
            {rain !== null ? formatNumberFr(rain, 1) : 'Indisponible'}
            {rain !== null && <span className="text-xs font-normal text-[#9AA5B4]">mm</span>}
          </div>
        </div>

        <div>
          <div className="text-[#9AA5B4]">Écart vs normale 1991–2020</div>
          <div
            className={`font-mono text-xl font-medium mt-1 tabular-nums ${
              anomaly === null
                ? 'text-[#9AA5B4]'
                : anomaly >= 0
                ? 'text-[#5EEAD4]'
                : 'text-[#FBBF24]'
            }`}
          >
            {anomaly !== null ? formatPercentFr(anomaly, 1) : 'Indisponible'}
          </div>
        </div>
      </div>

      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2 tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-[#9AA5B4]">Indice de sécheresse SPI-3</span>
          <span
            className={`font-mono ${
              spi3 === null
                ? 'text-[#9AA5B4]'
                : spi3 <= -1.0
                ? 'text-[#FBBF24]'
                : 'text-[#5EEAD4]'
            }`}
          >
            {spi3 !== null ? formatSignedNumberFr(spi3, 2) : 'Indisponible'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#9AA5B4]">Grille régionale (min – max)</span>
          <span className="font-mono text-[#F2F0EA]">
            {monthlyData.grid_stats.min_mm !== null && monthlyData.grid_stats.max_mm !== null
              ? `${formatNumberFr(monthlyData.grid_stats.min_mm, 1)} – ${formatNumberFr(monthlyData.grid_stats.max_mm, 1)} mm`
              : 'Indisponible'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#9AA5B4]">Jours agrégés / mailles</span>
          <span className="font-mono text-[#CBD5E1]">
            {monthlyData.grid_stats.day_count} j · {monthlyData.grid_stats.valid_pixels} pixels
          </span>
        </div>
      </div>

      {seriesStatus === 'ready' && seriesData && (
        <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5">
          <ChirpsSparkline
            points={seriesData.series}
            selectedPeriod={selectedPeriod ?? monthlyData.period_month}
            onSelectPeriod={onSelectPeriod}
          />
        </div>
      )}

      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3 text-[11px] text-[#9AA5B4] space-y-1 leading-relaxed">
        <div className="flex items-center gap-1.5 text-[#CBD5E1] font-medium">
          <CloudRain className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span>{monthlyData.source} · Estimation satellitaire</span>
        </div>
        <div className="text-[#64748B]">
          Couverture quotidienne RNL ({monthlyData.period_start.slice(0, 7)} à {monthlyData.period_end.slice(0, 7)}).
        </div>
      </div>
    </div>
  );
};
