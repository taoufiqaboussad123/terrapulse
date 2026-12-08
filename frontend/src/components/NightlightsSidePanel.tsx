import React from 'react';
import { AlertTriangle, CheckCircle2, CloudOff } from 'lucide-react';
import {
  formatIntegerFr,
  formatMonthFr,
  formatNumberFr,
  formatSignedNumberFr,
} from '../utils/formatters';
import type {
  NightlightsSeriesPoint,
  NightlightsSeriesResponse,
  NightlightsTerritoryRow,
} from './useNightlightsMapData';

interface NightlightsSidePanelProps {
  provinceName: string;
  monthRow: NightlightsTerritoryRow | undefined;
  seriesData: NightlightsSeriesResponse | null;
  seriesStatus: 'idle' | 'loading' | 'ready' | 'error';
  monthlyStatus: 'idle' | 'loading' | 'ready' | 'error';
  screenedOnly: boolean;
  selectedPeriod: string | null;
  onSelectPeriod: (periodMonth: string) => void;
}

function NightlightsSparkline({
  points,
  selectedPeriod,
  screenedOnly,
  onSelectPeriod,
}: {
  points: NightlightsSeriesPoint[];
  selectedPeriod: string | null;
  screenedOnly: boolean;
  onSelectPeriod: (periodMonth: string) => void;
}) {
  if (points.length === 0) return null;

  const width = 320;
  const height = 92;
  const padX = 6;
  const padY = 10;
  const maxVal = Math.max(
    0.5,
    ...points.map((p) => p.ntl_mean)
  );

  const toX = (idx: number) =>
    padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
  const toY = (val: number) =>
    height - padY - (val / maxVal) * (height - padY * 2);

  const unscreenedPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${toX(idx).toFixed(1)},${toY(p.ntl_mean).toFixed(1)}`)
    .join(' ');

  const selectedIdx = selectedPeriod
    ? points.findIndex((p) => p.period_month === selectedPeriod)
    : -1;
  const selectedPoint = selectedIdx >= 0 ? points[selectedIdx] : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] text-[#9AA5B4]">
        <span>Série mensuelle 2012–2025</span>
        <span className="font-mono tabular-nums">Max {formatNumberFr(maxVal, 2)} nW</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 rounded-md bg-[#05090E] border border-white/10"
        role="img"
        aria-label="Historique mensuel des lumières nocturnes 2012-2025"
      >
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#1E293B"
          strokeWidth="1"
        />
        <path
          d={unscreenedPath}
          fill="none"
          stroke={screenedOnly ? '#475569' : '#E09F24'}
          strokeWidth={screenedOnly ? '1' : '1.4'}
          strokeDasharray={screenedOnly ? '2 2' : undefined}
          opacity={screenedOnly ? 0.75 : 0.9}
        />
        {points.map((p, idx) => {
          if (!p.quality_screen || p.ntl_mean_screened === null) return null;
          const isSelected = idx === selectedIdx;
          return (
            <circle
              key={p.period_month}
              cx={toX(idx)}
              cy={toY(p.ntl_mean_screened)}
              r={isSelected ? 3.5 : 1.5}
              fill={isSelected ? '#5EEAD4' : '#FBBF24'}
              className="cursor-pointer"
              onClick={() => onSelectPeriod(p.period_month)}
            >
              <title>{`${formatMonthFr(p.period_month, true)} : ${formatNumberFr(p.ntl_mean_screened, 2)} nW/cm²/sr`}</title>
            </circle>
          );
        })}
        {selectedPoint && (
          <line
            x1={toX(selectedIdx)}
            y1={4}
            x2={toX(selectedIdx)}
            y2={height - 4}
            stroke="#5EEAD4"
            strokeWidth="1"
            strokeDasharray="2 2"
            opacity="0.7"
          />
        )}
      </svg>
      <div className="flex items-center justify-between text-[10px] text-[#64748B]">
        <span>janv. 2012</span>
        <span>Points jaunes : mois valides (≥ 80 %)</span>
        <span>déc. 2025</span>
      </div>
    </div>
  );
}

export const NightlightsSidePanel: React.FC<NightlightsSidePanelProps> = ({
  provinceName,
  monthRow,
  seriesData,
  seriesStatus,
  monthlyStatus,
  screenedOnly,
  selectedPeriod,
  onSelectPeriod,
}) => {
  if (!monthRow && monthlyStatus === 'error') {
    return (
      <div className="bg-[#070C12] border border-amber-500/30 rounded-lg p-3.5 text-xs text-[#FBBF24] space-y-1.5">
        <div className="flex items-center gap-1.5 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Données VIIRS indisponibles</span>
        </div>
        <p className="text-[#CBD5E1] leading-relaxed">
          Impossible de joindre <code>/api/nightlights/monthly</code> pour {provinceName}.
        </p>
      </div>
    );
  }

  if (!monthRow) {
    return (
      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 text-xs text-[#9AA5B4]">
        Chargement des mesures nocturnes pour {provinceName}…
      </div>
    );
  }

  const goodPct = monthRow.ntl_quality_prop_0_good * 100;
  const activeYoy = screenedOnly ? monthRow.ntl_screened_yoy_diff : monthRow.ntl_yoy_diff;

  return (
    <div className="space-y-4 text-xs">
      {/* Primary Radiance & Quality Screen */}
      <div className="grid grid-cols-2 gap-4 pb-4 border-b border-white/10">
        <div>
          <div className="text-[#9AA5B4]">
            {screenedOnly ? 'Radiance filtrée' : 'Radiance brute'} ({formatMonthFr(monthRow.period_month, true)})
          </div>
          {screenedOnly && monthRow.ntl_mean_screened === null ? (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-[#FBBF24]">
              <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Rejeté (qualité)</span>
            </div>
          ) : (
            <div className="font-mono text-2xl font-medium text-[#FBBF24] mt-1 tabular-nums">
              {formatNumberFr(
                screenedOnly ? (monthRow.ntl_mean_screened ?? monthRow.ntl_mean) : monthRow.ntl_mean,
                2
              )}
              <span className="text-xs font-normal text-[#9AA5B4] ml-1">nW/cm²/sr</span>
            </div>
          )}
        </div>

        <div>
          <div className="text-[#9AA5B4]">Pixels valides (seuil 80 %)</div>
          <div className="mt-1 flex items-center gap-1.5">
            {monthRow.quality_screen ? (
              <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
            )}
            <span
              className={`font-mono text-xl font-medium tabular-nums ${
                monthRow.quality_screen ? 'text-[#5EEAD4]' : 'text-[#FBBF24]'
              }`}
            >
              {formatNumberFr(goodPct, 1)}&nbsp;%
            </span>
          </div>
        </div>
      </div>

      {/* Derived Derivatives & Unscreened Reference */}
      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-2 tabular-nums">
        <div className="flex justify-between">
          <span className="text-[#9AA5B4]">Moyenne brute non filtrée</span>
          <span className="font-mono text-[#F2F0EA]">
            {formatNumberFr(monthRow.ntl_mean, 2)} nW/cm²/sr
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9AA5B4]">Moyenne mobile 3 mois (brut)</span>
          <span className="font-mono text-[#CBD5E1]">
            {monthRow.ntl_3m_trailing_mean !== null
              ? `${formatNumberFr(monthRow.ntl_3m_trailing_mean, 2)} nW/cm²/sr`
              : 'Indisponible'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#9AA5B4]">
            Écart sur 1 an ({screenedOnly ? 'filtré' : 'brut'})
          </span>
          <span
            className={`font-mono ${
              activeYoy === null
                ? 'text-[#9AA5B4]'
                : activeYoy >= 0
                ? 'text-[#5EEAD4]'
                : 'text-[#FBBF24]'
            }`}
          >
            {activeYoy !== null ? `${formatSignedNumberFr(activeYoy, 2)} nW/cm²/sr` : 'Indisponible'}
          </span>
        </div>
      </div>

      {/* 2012-2025 Sparkline */}
      {seriesStatus === 'ready' && seriesData && (
        <div className="bg-[#070C12] border border-white/10 rounded-lg p-3.5 space-y-3">
          <NightlightsSparkline
            points={seriesData.series}
            selectedPeriod={selectedPeriod}
            screenedOnly={screenedOnly}
            onSelectPeriod={onSelectPeriod}
          />
          <div className="pt-2 border-t border-white/10 flex justify-between text-[11px] text-[#9AA5B4] tabular-nums">
            <span>
              Qualité 2012–2025 :{' '}
              <strong className="text-[#F2F0EA] font-mono">
                {formatIntegerFr(seriesData.territory.accepted)}/{formatIntegerFr(seriesData.territory.observations)}
              </strong>{' '}
              mois valides
            </span>
            <span className="font-mono text-[#CBD5E1]">
              {formatNumberFr(seriesData.territory.mean_good_share * 100, 1)}&nbsp;% moy.
            </span>
          </div>
        </div>
      )}

      {/* Provenance & Geometry Status */}
      <div className="bg-[#070C12] border border-white/10 rounded-lg p-3 text-[11px] text-[#9AA5B4] space-y-1 leading-relaxed">
        <div>
          <span className="text-[#CBD5E1] font-medium">Source :</span> {monthRow.source_name} · Dérivé (non officiel)
        </div>
        <div>
          <span className="text-[#CBD5E1] font-medium">Code ADM2 :</span>{' '}
          <span className="font-mono">{monthRow.wb_adm2_code}</span> ({monthRow.territory_id})
        </div>
        <div className="text-[#64748B]">
          Correspondance par libellé WB ADM2 ; équivalence géométrique avec CHIRPS non vérifiée.
        </div>
      </div>
    </div>
  );
};
