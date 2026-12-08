import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Compass,
  Droplets,
  Layers,
  Scale,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { RealBasemapStyle, RealLeafletMap, RealMapMarker, RealMapProvinceStyle, territoryIds } from './RealLeafletMap';
import { PROVINCES } from '../data/ttaData';

export interface WaViewMetaLite {
  view_id: string;
  module: string;
  visualization: string;
  status: string;
  available: boolean;
}

interface WaViewDataPayload {
  view_id: string;
  module: string;
  visualization: string;
  status: string;
  columns?: string[];
  total_rows?: number;
  rows?: Record<string, string | null>[];
  geojson?: GeoJSON.FeatureCollection;
}

const localTerritoryViews = new Set(['ndvi', 'yield_nowcast']);
const regionalSeriesViews = new Set(['spi', 'climate_monthly']);
const yieldProvinceCodes: Record<string, string> = {
  '01.051': 'TTA-AH', '01.151': 'TTA-CH', '01.227': 'TTA-FA', '01.331': 'TTA-LA',
  '01.405': 'TTA-MF', '01.511': 'TTA-OU', '01.571': 'TTA-TA', '01.573': 'TTA-TE',
};
const unfilteredViews = new Set(['hydro_points', 'hydro_forecast', 'reservoir_surface', 'stock_candidates', 'classification', 'reliability', 'policy_allocations', 'policy_scenarios', 'policy_sensitivity', 'investment_portfolio']);

type WorkspaceId = 'pulse' | 'hydro' | 'agro' | 'risk' | 'policy';

interface WorkspaceDef {
  id: WorkspaceId;
  title: string;
  subtitle: string;
  pillars: string;
  icon: React.ReactNode;
  views: string[];
}

const WORKSPACES: WorkspaceDef[] = [
  {
    id: 'pulse',
    title: 'Situation territoriale',
    subtitle: 'Carte des territoires, stations hydrologiques et indicateurs de stress.',
    pillars: 'COMMON + P1–P4',
    icon: <Compass className="w-4 h-4" />,
    views: ['territory_boundaries', 'hydro_points', 'spi', 'ndvi', 'exposure', 'drought_snapshot', 'water_proxies', 'climate_monthly', 'stock_candidates'],
  },
  {
    id: 'hydro',
    title: 'Climat et barrages',
    subtitle: 'Anomalies climatiques, prévisions de débit et suivi des barrages.',
    pillars: 'P1 + P6',
    icon: <Droplets className="w-4 h-4" />,
    views: [
      'climate_monthly',
      'spi',
      'climate_trends',
      'hydro_points',
      'hydro_forecast',
      'forecast_skill',
      'reservoir_surface',
      'reservoir_forecast',
      'stock_candidates',
    ],
  },
  {
    id: 'agro',
    title: 'Agriculture et rendements',
    subtitle: 'État de la végétation, productivité de l’eau et estimations de rendement.',
    pillars: 'P2 + P5 + P8',
    icon: <Sprout className="w-4 h-4" />,
    views: [
      'ndvi',
      'wapor',
      'climate_lags',
      'annual_stress',
      'classification',
      'yield_nowcast',
      'campaign_skill',
    ],
  },
  {
    id: 'risk',
    title: 'Sécheresse et inondations',
    subtitle: 'Exposition aux inondations, suivi des sécheresses et incertitudes.',
    pillars: 'P3 + P4',
    icon: <ShieldAlert className="w-4 h-4" />,
    views: [
      'exposure',
      'flood_transitions',
      'flood_masks',
      'drought_snapshot',
      'recovery',
      'reliability',
    ],
  },
  {
    id: 'policy',
    title: 'Bilan et allocation de l’eau',
    subtitle: 'Bilan hydrique, investissements et scénarios de répartition de l’eau.',
    pillars: 'P7 + P9',
    icon: <Scale className="w-4 h-4" />,
    views: [
      'policy_allocations',
      'policy_scenarios',
      'policy_sensitivity',
      'water_proxies',
      'investment_portfolio',
      'economic_structure',
    ],
  },
];

function toNum(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const collator = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
const monthFormat = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeZone: 'UTC' });
const provinces = PROVINCES.map(({ id, name }) => ({
  code: territoryIds[id].replace(/^ma:/, ''),
  name,
})).sort((a, b) => collator.compare(a.name, b.name));
const territoryNames = new Map(provinces.flatMap(({ code, name }) => [
  [code, name], [code.replace(/^0|\./g, ''), name], [yieldProvinceCodes[code], name],
]));
const labels: Record<string, string> = {
  precipitation: 'Précipitations', rain_chirps: 'Précipitations CHIRPS',
  temperature: 'Température', t2m: 'Température à 2 m', t2m_mean: 'Température moyenne à 2 m',
  tp_sum: 'Précipitations cumulées', vpd_mean: 'Déficit moyen de pression de vapeur',
  rootzone_0_100cm_mean: 'Humidité de la zone racinaire (0–100 cm)',
  domestic: 'Eau potable', agriculture: 'Agriculture', industry: 'Industrie',
  environment: 'Environnement', severe: 'Sécheresse sévère', dry: 'Sec', normal: 'Normal', wet: 'Humide',
  baseline: 'Référence', reference: 'Climat de référence', efficiency: 'Efficacité', reuse: 'Réutilisation',
  combined: 'Efficacité et réutilisation', expansion: 'Extension',
  combined_expansion: 'Efficacité, réutilisation et extension',
  jan: 'Janvier', feb: 'Février', modis: 'MODIS', completed_2025: 'Achevé en 2025', candidate: 'Masque candidat', strict: 'Masque strict',
  majority: 'Classe majoritaire', rf: 'Forêt aléatoire', extra: 'Arbres extrêmement randomisés',
  exploratory_reused_zones_not_independent: 'Exploratoire · zones réutilisées',
  retrospective_snapshot_not_live: 'Prévision rétrospective',
  surface_candidate: 'Surface indicative', pending_validation: 'Validation en attente',
  ocr_pending_visual_review: 'OCR à vérifier', exploratory_not_causal: 'Corrélation exploratoire',
  mask_definition_sensitivity_not_ground_truth: 'Sensibilité au choix du masque',
  conditional_demo: 'Simulation conditionnelle', territorial_proxy_not_water_account: 'Indicateur territorial indirect',
};

function displayLabel(raw: string | null | undefined, key = ''): string {
  if (!raw) return '—';
  if (['territory_id', 'territory_code', 'province_code'].includes(key)) {
    const code = raw.replace(/^ma:/, '');
    return territoryNames.get(code) ?? (code === '01' || code === 'TTA' ? 'Tanger-Tétouan-Al Hoceïma' : raw);
  }
  if (/^\d{4}-\d{2}(?:-\d{2})?$/.test(raw)) {
    const date = new Date(raw.length === 7 ? raw + '-01' : raw);
    if (!Number.isNaN(date.valueOf())) return (raw.length === 7 || key === 'month' || key === 'period' && raw.endsWith('-01') ? monthFormat : dayFormat).format(date);
  }
  return labels[raw.toLowerCase()] ?? raw.replaceAll('_', ' ');
}

function fmtNum(v: number | null, digits = 2): string {
  if (v === null) return '—';
  return v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
}

type MetricRow = Record<string, string | null>;

function seriesLabel(row: MetricRow, keys: string): string {
  return keys.split(' ').filter((key) => row[key]).map((key) => {
    const label = displayLabel(row[key], key);
    if (key === 'point_id') return 'Point EFAS ' + label;
    if (key === 'horizon' && /^\d+$/.test(label)) return label + ' mois';
    if (key === 'lag_months') return 'Décalage ' + label + ' mois';
    if (key === 'saving') return 'Économie ' + fmtNum(toNum(row[key]));
    if (key === 'reuse') return 'Réutilisation ' + label;
    return label;
  }).join(' · ');
}

const QualityBadge: React.FC<{ rows?: Record<string, string | null>[] }> = ({ rows }) => {
  if (!rows || rows.length === 0) return null;
  const statuses = new Set(rows.map((r) => r.status || r.quality_status).filter(Boolean));
  const coverageVals = rows
    .map((r) => toNum(r.valid_pixel_pct ?? r.reference_coverage_pct ?? (r.opt_coverage == null ? null : String(Number(r.opt_coverage) * 100))))
    .filter((n): n is number => n !== null);
  const avgCov =
    coverageVals.length > 0
      ? coverageVals.reduce((a, b) => a + b, 0) / coverageVals.length
      : null;

  if (statuses.size === 0 && avgCov === null) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-[#18232E] text-[#AAB6C4] border border-[#ffffff1a]">
      {avgCov !== null && <span>Couverture : {fmtNum(avgCov, 0)} %</span>}
      {statuses.size > 0 && <span>{Array.from(statuses).slice(0, 2).map((status) => displayLabel(status)).join(', ')}</span>}
    </span>
  );
};

const MiniLineChart: React.FC<{
  rows: Record<string, string | null>[];
  xKey: string;
  yKey: string;
  lowerKey?: string;
  upperKey?: string;
  color?: string;
  label: string;
  seriesKeys?: string;
  chartHeight?: string;
  onActiveSeriesRowChange?: (row: MetricRow | null) => void;
  selectedSeriesIdKey?: string;
  selectedSeriesId?: string | null;
  onSelectedSeriesIdChange?: (id: string) => void;
}> = ({ rows, xKey, yKey, lowerKey, upperKey, color = '#5EEAD4', label, seriesKeys = '', chartHeight = 'h-36', onActiveSeriesRowChange, selectedSeriesIdKey, selectedSeriesId, onSelectedSeriesIdChange }) => {
  const [selectedSeries, setSelectedSeries] = useState('');
  const series = useMemo(() => {
    const groups = new Map<string, MetricRow[]>();
    for (const row of rows) {
      if (!row[xKey] || toNum(row[yKey]) === null) continue;
      const name = seriesLabel(row, seriesKeys);
      const group = groups.get(name) ?? [];
      group.push(row);
      groups.set(name, group);
    }
    return groups;
  }, [rows, xKey, yKey, seriesKeys]);
  const seriesOptions = [...series.keys()].sort(collator.compare);
  const seriesForSelectedId = selectedSeriesIdKey && selectedSeriesId
    ? [...series].find(([, group]) => group[0]?.[selectedSeriesIdKey] === selectedSeriesId)?.[0]
    : undefined;
  const activeSeries = seriesForSelectedId ?? (series.has(selectedSeries) ? selectedSeries : (seriesOptions[0] ?? ''));
  useEffect(() => {
    onActiveSeriesRowChange?.((series.get(activeSeries) ?? [])[0] ?? null);
  }, [activeSeries, series, onActiveSeriesRowChange]);
  const points = useMemo(() => {
    return (series.get(activeSeries) ?? [])
      .map((r) => ({
        xLabel: r[xKey]!,
        y: toNum(r[yKey]),
        lo: lowerKey ? toNum(r[lowerKey]) : null,
        hi: upperKey ? toNum(r[upperKey]) : null,
      }))
      .filter((p): p is { xLabel: string; y: number; lo: number | null; hi: number | null } => p.y !== null)
      .sort((a, b) => {
        const left = toNum(a.xLabel), right = toNum(b.xLabel);
        return left !== null && right !== null ? left - right : collator.compare(a.xLabel, b.xLabel);
      })
      .slice(-40);
  }, [series, activeSeries, xKey, yKey, lowerKey, upperKey]);

  if (!points.length) {
    return (
      <div className="h-32 flex items-center justify-center text-xs text-[#9BA9BA] bg-[#0A1016] rounded-lg border border-dashed border-[#ffffff1a]">
        Données insuffisantes pour {label}
      </div>
    );
  }

  const allVals = points.flatMap((p) =>
    [p.y, p.lo, p.hi].filter((v): v is number => v !== null)
  );
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const span = max - min || 1;
  const w = 320;
  const h = 110;
  const pad = 8;

  const xValues = points.map(({ xLabel }) => /^\d{4}-\d{2}/.test(xLabel) ? Date.parse(xLabel) : Number(xLabel));
  const numericAxis = xValues.every(Number.isFinite);
  const xMin = numericAxis ? Math.min(...xValues) : 0;
  const xSpan = numericAxis ? Math.max(...xValues) - xMin : points.length - 1;
  const toX = (i: number) => pad + (xSpan ? ((numericAxis ? xValues[i] : i) - xMin) / xSpan : 0.5) * (w - pad * 2);
  const toY = (v: number) => h - pad - ((v - min) / span) * (h - pad * 2);

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.y).toFixed(1)}`)
    .join(' ');

  const hasBand = points.every((p) => p.lo !== null && p.hi !== null);
  const bandPath = hasBand
    ? [
        ...points.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.hi!).toFixed(1)}`),
        ...[...points].reverse().map((p, i) => `L${toX(points.length - 1 - i).toFixed(1)},${toY(p.lo!).toFixed(1)}`),
        'Z',
      ].join(' ')
    : '';

  const latest = points[points.length - 1];

  return (
    <div className="space-y-1.5">
      {seriesOptions.length > 1 ? (
        <select aria-label={`Série : ${label}`} value={activeSeries} onChange={(event) => {
          const group = series.get(event.target.value) ?? [];
          setSelectedSeries(event.target.value);
          if (selectedSeriesIdKey && group[0]?.[selectedSeriesIdKey]) onSelectedSeriesIdChange?.(group[0][selectedSeriesIdKey]!);
        }} className="max-w-full rounded border border-[#ffffff1a] px-2 py-1 text-xs">
          {seriesOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      ) : activeSeries && <p className="text-xs text-[#AAB6C4]">{activeSeries}</p>}
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-[#F2F0EA]">{label}</span>
        <span className="font-mono text-[#5EEAD4] font-semibold">
          {fmtNum(latest.y)} <span className="text-[10px] text-[#9BA9BA] font-normal">({displayLabel(latest.xLabel, xKey)})</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label} preserveAspectRatio="none" className={`w-full ${chartHeight} bg-[#0A1016] rounded-lg border border-[#ffffff1a]`}>
        {[pad, h / 2, h - pad].map((y) => (
          <line key={y} x1={pad} x2={w - pad} y1={y} y2={y} stroke="#253341" strokeDasharray="3 4" />
        ))}
        {bandPath && <path d={bandPath} fill={color} fillOpacity={0.14} />}
        <path d={linePath} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <circle cx={toX(points.length - 1)} cy={toY(latest.y)} r={2.8} fill={color} />
      </svg>
      <div className="flex justify-between text-[10px] text-[#9BA9BA] font-mono">
        <span>{displayLabel(points[0].xLabel, xKey)}</span>
        <span>{displayLabel(latest.xLabel, xKey)}</span>
      </div>
    </div>
  );
};

const MiniBarList: React.FC<{
  rows: Record<string, string | null>[];
  labelKey: string;
  valueKey: string;
  color?: string;
  unit?: string;
  contextKeys?: string;
  timeOrder?: boolean;
  scale?: number;
  groupKey?: string;
  groupLabelKeys?: string;
  groupLabel?: string;
  diverging?: boolean;
}> = ({
  rows, labelKey, valueKey, color = '#0F5C5E', unit = '', contextKeys = '',
  timeOrder = false, scale = 1, groupKey, groupLabelKeys, groupLabel, diverging = false,
}) => {
  const [selectedGroup, setSelectedGroup] = useState('');
  const groups = new Map<string, string>();
  for (const row of rows) {
    const id = groupKey ? row[groupKey] : null;
    if (id && groupKey) groups.set(id, seriesLabel(row, groupLabelKeys ?? groupKey));
  }
  const activeGroup = groups.has(selectedGroup) ? selectedGroup : groups.has('01') ? '01' : groups.keys().next().value;
  const items = rows
    .filter((row) => !groupKey || row[groupKey] === activeGroup)
    .map((row) => ({
      label: seriesLabel(row, labelKey + ' ' + contextKeys) || '—',
      rawLabel: row[labelKey] ?? '',
      val: toNum(row[valueKey]),
    }))
    .filter((item): item is { label: string; rawLabel: string; val: number } => item.val !== null)
    .sort((a, b) => timeOrder ? collator.compare(a.rawLabel, b.rawLabel) : b.val - a.val || collator.compare(a.label, b.label))
    .slice(timeOrder ? -8 : 0, timeOrder ? undefined : 8);

  if (items.length === 0) {
    return (
      <div className="h-28 flex items-center justify-center text-xs text-[#9BA9BA] bg-[#0A1016] rounded-lg border border-dashed border-[#ffffff1a]">
        Aucune valeur numérique disponible
      </div>
    );
  }

  const max = Math.max(...items.map((d) => Math.abs(d.val)), 1);

  return (
    <div className="space-y-2">
      {groupKey && activeGroup && (
        <label className="flex flex-wrap items-center gap-2 text-xs text-[#AAB6C4]">
          {groupLabel}
          <select value={activeGroup} onChange={(event) => setSelectedGroup(event.target.value)} className="max-w-full rounded border border-[#ffffff1a] px-2 py-1 text-[#F2F0EA]">
            {[...groups].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="space-y-0.5">
          <div className="flex justify-between text-xs">
            <span className="text-[#F2F0EA] max-w-[72%]">{item.label}</span>
            <span className="font-mono text-[#AAB6C4]">
              {fmtNum(item.val * scale)}
              {unit}
            </span>
          </div>
          <div className="relative h-2 bg-[#263545] rounded-full overflow-hidden">
            {diverging && <div aria-hidden="true" className="absolute inset-y-0 left-1/2 z-10 w-px bg-[#AAB6C4]" />}
            <div
              className="absolute h-full rounded-full"
              style={{
                left: diverging && item.val >= 0 ? "50%" : undefined,
                right: diverging && item.val < 0 ? "50%" : undefined,
                width: String((Math.abs(item.val) / max) * (diverging ? 50 : 100)) + "%",
                backgroundColor: item.val < 0 ? '#C2410C' : color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

const YieldForecastPanel: React.FC<{ rows: MetricRow[] }> = ({ rows }) => {
  const dimensions = ['territory_code', 'year', 'horizon', 'scope', 'model'] as const;
  const options = useMemo(() => Object.fromEntries(dimensions.map((key) => {
    const values = [...new Set(rows.map((row) => row[key]).filter((value): value is string => Boolean(value)))];
    return [key, values.sort((a, b) => key === 'year' ? Number(b) - Number(a) : collator.compare(displayLabel(a, key), displayLabel(b, key)))];
  })) as Record<(typeof dimensions)[number], string[]>, [rows]);
  const [selected, setSelected] = useState<Partial<Record<(typeof dimensions)[number], string>>>({});
  const active = Object.fromEntries(dimensions.map((key) => [key, options[key].includes(selected[key] ?? '') ? selected[key] : options[key][0] ?? ''])) as Record<(typeof dimensions)[number], string>;
  const filtered = rows.filter((row) => dimensions.every((key) => !active[key] || row[key] === active[key]))
    .map((row) => ({ crop: displayLabel(row.crop, 'crop'), value: toNum(row.predicted) }))
    .filter((row): row is { crop: string; value: number } => row.value !== null)
    .sort((a, b) => b.value - a.value || collator.compare(a.crop, b.crop));
  const maximum = Math.max(...filtered.map((row) => row.value), 0);

  if (!rows.length) return <div className="h-28 flex items-center justify-center text-xs text-[#9BA9BA] bg-[#0A1016] rounded-lg border border-dashed border-[#ffffff1a]">Aucune prévision de rendement disponible</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {dimensions.map((key) => options[key].length > 1 && (
          <label key={key} className="flex items-center gap-1.5 text-[11px] text-[#AAB6C4]">
            {({ territory_code: 'Territoire', year: 'Année', horizon: 'Période', scope: 'Variables', model: 'Modèle' })[key]}
            <select aria-label={`Prévision · ${{ territory_code: 'territoire', year: 'année', horizon: 'période', scope: 'variables', model: 'modèle' }[key]}`} value={active[key]} onChange={(event) => setSelected((current) => ({ ...current, [key]: event.target.value }))} className="max-w-40 rounded-lg border border-[#ffffff1a] bg-[#0A1016] px-2 py-1.5 text-xs text-[#F2F0EA]">
              {options[key].map((value) => <option key={value} value={value}>{displayLabel(value, key)}</option>)}
            </select>
          </label>
        ))}
      </div>
      {filtered.length ? (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between text-[11px] uppercase tracking-wide text-[#8FA0B0]"><span>Culture</span><span>Rendement prédit</span></div>
          {filtered.map((item, index) => (
            <div key={`${item.crop}-${index}`} className="grid grid-cols-[minmax(90px,0.8fr)_minmax(90px,1.6fr)_auto] items-center gap-3">
              <span className="truncate text-sm text-[#D7DEE6]">{item.crop}</span>
              <div className="h-2.5 rounded-full bg-[#263545] overflow-hidden"><div className="h-full rounded-full bg-[#D6A84F]" style={{ width: `${maximum > 0 ? (item.value / maximum) * 100 : 0}%` }} /></div>
              <span className="min-w-12 text-right font-mono text-sm text-[#F2F0EA]">{fmtNum(item.value)}</span>
            </div>
          ))}
        </div>
      ) : <div className="h-24 flex items-center justify-center text-xs text-[#9BA9BA]">Aucune valeur pour cette combinaison.</div>}
      <p className="text-[11px] text-[#8FA0B0]">Estimation du modèle sélectionné, à interpréter comme un résultat expérimental.</p>
    </div>
  );
};

const CompactMetricTable: React.FC<{
  rows: Record<string, string | null>[];
  columns: { key: string; label: string; numeric?: boolean }[];
}> = ({ rows, columns }) => {
  const [sort, setSort] = useState<{ key: string; descending: boolean } | null>(null);
  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((item) => item.key === sort.key);
    const direction = sort.descending ? -1 : 1;
    return [...rows].sort((a, b) => {
      const left = a[sort.key], right = b[sort.key];
      if (left == null || right == null) return left == null ? Number(right != null) : -1;
      return direction * (column?.numeric
        ? (toNum(left) ?? 0) - (toNum(right) ?? 0)
        : collator.compare(displayLabel(left, sort.key), displayLabel(right, sort.key)));
    });
  }, [rows, columns, sort]);
  if (!sortedRows.length) {
    return (
      <div className="h-24 flex items-center justify-center text-xs text-[#9BA9BA] bg-[#0A1016] rounded-lg border border-dashed border-[#ffffff1a]">
        Aucune ligne disponible
      </div>
    );
  }
  return (
    <div className="max-h-72 overflow-auto border border-[#ffffff1a] rounded-lg">
      <table className="w-full text-xs text-left">
        <thead className="sticky top-0 bg-[#0A1016] text-[#AAB6C4] border-b border-[#ffffff1a]">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.descending ? 'descending' : 'ascending') : undefined} className="px-2.5 py-1.5 font-medium whitespace-nowrap">
                {c.key === 'flood_geography' ? c.label : <button type="button" onClick={() => setSort({ key: c.key, descending: sort?.key === c.key ? !sort.descending : Boolean(c.numeric) })}>
                  {c.label}{sort?.key === c.key ? (sort.descending ? ' ↓' : ' ↑') : ''}
                </button>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#263545]">
          {sortedRows.map((r, i) => (
            <tr key={i} className="hover:bg-[#0A1016]">
              {columns.map((c) => {
                const raw = c.key === 'flood_geography'
                  ? (r.territory_id?.split('.').length === 2 ? 'Province ou préfecture' : r.territory_id?.split('.').length === 4 ? 'Commune' : null)
                  : r[c.key];
                const num = c.numeric ? toNum(raw) : null;
                return (
                  <td
                    key={c.key}
                    className={`px-2.5 py-1.5 whitespace-nowrap ${
                      c.numeric ? 'font-mono text-[#F2F0EA]' : 'text-[#AAB6C4]'
                    }`}
                  >
                    {c.numeric ? fmtNum(num, c.key === 'p_unadjusted' ? 4 : 2) : displayLabel(raw, c.key)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ClimateTrendsPanel: React.FC<{ rows: MetricRow[] }> = ({ rows }) => {
  const variables = useMemo(() => [...new Set(rows.map((row) => row.variable_id).filter((value): value is string => Boolean(value)))], [rows]);
  const [selectedVariable, setSelectedVariable] = useState('precipitation');
  const variable = variables.includes(selectedVariable) ? selectedVariable : (variables[0] ?? '');
  const selectedRows = useMemo(() => rows
    .filter((row) => row.variable_id === variable && toNum(row.slope_per_decade) !== null)
    .sort((a, b) => collator.compare(displayLabel(a.territory_id, 'territory_id'), displayLabel(b.territory_id, 'territory_id'))), [rows, variable]);
  const domain = selectedRows.flatMap((row) => [toNum(row.lower95), toNum(row.upper95)]).filter((value): value is number => value !== null);
  const minimum = Math.min(0, ...domain);
  const maximum = Math.max(0, ...domain);
  const span = maximum - minimum || 1;
  const zero = ((0 - minimum) / span) * 100;
  const unit = selectedRows[0]?.unit;
  const unitLabel: Record<string, string> = { mm: 'mm', 'm3/m3': 'm³/m³', degC: '°C', kPa: 'kPa' };

  if (!selectedRows.length) return <div className="h-24 flex items-center justify-center text-xs text-[#9BA9BA]">Aucune tendance disponible pour cette variable.</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[#F2F0EA]">Pente estimée · {selectedRows[0].start}–{selectedRows[0].end}</p>
          <p className="text-xs text-[#AAB6C4]">Variation par décennie · estimation et intervalle de confiance à 95 %</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-[#AAB6C4]">
          Variable
          <select aria-label="Variable climatique" value={variable} onChange={(event) => setSelectedVariable(event.target.value)} className="rounded-lg border border-[#ffffff1a] bg-[#0A1016] px-3 py-2 text-sm text-[#F2F0EA]">
            {variables.map((item) => <option key={item} value={item}>{displayLabel(item, 'variable_id')}</option>)}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-[minmax(110px,0.8fr)_minmax(120px,2fr)_minmax(150px,1.1fr)] items-center gap-x-4 border-b border-white/10 pb-2 text-[11px] uppercase tracking-wide text-[#8FA0B0]">
        <span>Territoire</span><span className="text-center">Baisse <span className="px-2 text-[#5E7182]">← 0 →</span> hausse</span><span className="text-right">Pente · IC 95 %</span>
      </div>
      <div className="space-y-1">
        {selectedRows.map((row) => {
          const slope = toNum(row.slope_per_decade)!;
          const lower = toNum(row.lower95) ?? slope;
          const upper = toNum(row.upper95) ?? slope;
          const p = toNum(row.p_unadjusted);
          const signal = p !== null && p < 0.05;
          const left = ((lower - minimum) / span) * 100;
          const width = Math.max(0.7, ((upper - lower) / span) * 100);
          const point = ((slope - minimum) / span) * 100;
          return (
            <div key={`${row.territory_id}-${row.variable_id}`} className="grid grid-cols-[minmax(110px,0.8fr)_minmax(120px,2fr)_minmax(150px,1.1fr)] items-center gap-x-4 rounded-lg px-2 py-2 hover:bg-white/[0.03]">
              <span className="truncate text-sm text-[#D7DEE6]">{displayLabel(row.territory_id, 'territory_id')}</span>
              <div className="relative h-6" aria-label={`${displayLabel(row.territory_id, 'territory_id')} : ${fmtNum(slope)} ${unitLabel[unit ?? ''] ?? unit ?? ''} par décennie, intervalle ${fmtNum(lower)} à ${fmtNum(upper)}`}>
                <span className="absolute inset-y-0 w-px bg-[#718096]/70" style={{ left: `${zero}%` }} />
                <span className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ left: `${left}%`, width: `${width}%`, backgroundColor: signal ? (slope < 0 ? '#F59E0B' : '#2DD4BF') : '#64748B' }} />
                <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0D151D]" style={{ left: `${point}%`, backgroundColor: signal ? (slope < 0 ? '#FBBF24' : '#5EEAD4') : '#AAB6C4' }} />
              </div>
              <div className="flex items-center justify-end gap-2 text-right">
                <span className="font-mono text-sm text-[#F2F0EA]">{fmtNum(slope)} <span className="text-[10px] text-[#9BA9BA]">{unitLabel[unit ?? ''] ?? unit ?? ''}</span></span>
                <span title={p === null ? 'Valeur p indisponible' : `p = ${fmtNum(p, 4)}`} className={`rounded-full px-2 py-1 text-[10px] whitespace-nowrap ${signal ? 'bg-[#123A35] text-[#5EEAD4]' : 'bg-[#18232E] text-[#AAB6C4]'}`}>
                  {signal ? 'p < 0,05' : p === null ? 'p indisponible' : 'non concluant'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-[#8FA0B0]">Le point montre la pente ; le trait, son intervalle à 95 %. « Non concluant » indique que p ≥ 0,05. Ce résultat n’établit pas à lui seul une tendance statistiquement significative.</p>
    </div>
  );
};

const TerritorialBriefing: React.FC<{
  territory: string;
  water: MetricRow[];
  climate: MetricRow[];
  vegetation: MetricRow[];
  loading: boolean;
  onOpenAgro: () => void;
}> = ({ territory, water, climate, vegetation, loading, onOpenAgro }) => {
  const name = displayLabel(territory, 'territory_id');
  const annual = water.filter((row) => row.territory_id === territory && row.year)
    .sort((a, b) => collator.compare(b.year!, a.year!));
  const latest = annual[0];
  const previous = annual.find((row) => Number(row.year) === Number(latest?.year) - 1);
  const balance = toNum(latest?.rain_minus_eta_mm);
  const previousBalance = toNum(previous?.rain_minus_eta_mm);
  const ndviCode = territory.replace(/^0|\./g, '');
  const vegetationByMonth = new Map(vegetation
    .filter((row) => row.province_code === ndviCode && row.dataset === 'modis' && row.period && toNum(row.ndvi_mean) !== null)
    .map((row) => [row.period!, row]));
  const pairedRainfall = climate
    .filter((row) => row.territory_id === territory && row.source_id === 'chirps_v3_rnl' &&
      row.variable_id === 'precipitation' && row.month && toNum(row.value) !== null &&
      vegetationByMonth.has(row.month.slice(0, 7)))
    .sort((a, b) => collator.compare(b.month!, a.month!))
    .slice(0, 12);
  const rainfall = pairedRainfall[0];
  const period = rainfall?.month?.slice(0, 7);
  const ndvi = period ? vegetationByMonth.get(period) : undefined;
  const anomaly = toNum(rainfall?.anomaly);
  const vegetationAnomaly = toNum(ndvi?.ndvi_z);
  return (
    <section aria-labelledby="decision-briefing" className="rounded-xl border border-[#ffffff1a] bg-[#0D151D] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="decision-briefing" className="font-serif text-2xl text-[#F2F0EA]">Point de situation · {name}</h3>
          <p className="mt-1 text-sm text-[#AAB6C4]">Quels signaux méritent une vérification sur le terrain ?</p>
        </div>
        <button type="button" onClick={onOpenAgro} className="rounded-md border border-[#0F5C5E] px-3 py-2 text-sm font-medium text-[#5EEAD4]">
          Approfondir les signaux agricoles
        </button>
      </div>
      {loading ? <p role="status" className="text-sm text-[#AAB6C4]">Chargement du point de situation…</p> : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg bg-[#0A1016] p-4">
            <h4 className="font-medium text-[#F2F0EA]">Pluie moins évapotranspiration réelle</h4>
            {latest && balance !== null ? (
              <>
                <p className="mt-2 text-xl font-semibold text-[#5EEAD4]">{fmtNum(balance)} mm en {latest.year}</p>
                {previousBalance !== null && <p className="mt-1 text-sm text-[#AAB6C4]">{fmtNum(previousBalance)} mm en {previous?.year}.</p>}
              </>
            ) : <p className="mt-2 text-sm text-[#AAB6C4]">Valeur annuelle indisponible.</p>}
            <p className="mt-2 text-xs text-[#AAB6C4]">Indicateur territorial indirect. Source : données P7 du volet eau et agriculture.</p>
          </div>
          <div className="rounded-lg bg-[#0A1016] p-4">
            <h4 className="font-medium text-[#F2F0EA]">Pluie et végétation sur le même mois</h4>
            {period && rainfall && ndvi ? (
              <>
                <p className="mt-2 text-sm font-semibold text-[#5EEAD4]">{displayLabel(period)} · dernier mois commun</p>
                <p className="mt-1 text-sm text-[#F2F0EA]">Pluie : {fmtNum(toNum(rainfall.value))} mm{anomaly !== null && ' · écart à la normale : ' + fmtNum(anomaly) + ' mm'}.</p>
                <p className="mt-1 text-sm text-[#F2F0EA]">NDVI : {fmtNum(toNum(ndvi.ndvi_mean), 3)}{vegetationAnomaly !== null && ' · écart standardisé : ' + fmtNum(vegetationAnomaly)}.</p>
                <p className="mt-2 text-xs text-[#AAB6C4]">Sources : CHIRPS et MODIS. Comparaison exploratoire pour orienter la vérification.</p>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-[#5EEAD4]">Voir les derniers mois comparables</summary>
                  <div className="mt-2">
                    <CompactMetricTable
                      rows={pairedRainfall.map((row) => ({
                        month: row.month,
                        rain: row.value,
                        anomaly: row.anomaly,
                        ndvi: vegetationByMonth.get(row.month!.slice(0, 7))?.ndvi_mean ?? null,
                      }))}
                      columns={[
                        { key: 'month', label: 'Mois' },
                        { key: 'rain', label: 'Pluie (mm)', numeric: true },
                        { key: 'anomaly', label: 'Écart (mm)', numeric: true },
                        { key: 'ndvi', label: 'NDVI', numeric: true },
                      ]}
                    />
                    <p className="mt-2 text-xs text-[#AAB6C4]">Le tableau affiche les mois où les deux sources ont une valeur. Un mois absent correspond à une donnée manquante dans au moins une source.</p>
                  </div>
                </details>
              </>
            ) : <p className="mt-2 text-sm text-[#AAB6C4]">Aucun mois commun disponible pour ce territoire.</p>}
          </div>
        </div>
      )}
    </section>
  );
};

const ScenarioComparison: React.FC<{ scenarios: MetricRow[]; allocations: MetricRow[] }> = ({ scenarios, allocations }) => {
  const [selectedClimate, setSelectedClimate] = useState('severe');
  const [selectedPolicy, setSelectedPolicy] = useState('combined');
  const climates = [...new Set(scenarios.map((row) => row.climate).filter((climate): climate is string => Boolean(climate)))];
  const climate = climates.includes(selectedClimate) ? selectedClimate : climates[0];
  const baseline = scenarios.find((row) => row.climate === climate && row.policy === 'baseline');
  const alternatives = scenarios.filter((row) => row.climate === climate && row.policy !== 'baseline');
  const alternative = alternatives.find((row) => row.policy === selectedPolicy) ?? alternatives[0];
  if (!baseline || !alternative) return null;
  const baselineSectors = allocations.filter((row) => row.scenario_id === baseline.scenario_id);
  const alternativeSectors = allocations.filter((row) => row.scenario_id === alternative.scenario_id);
  const sectors = [...new Set([...baselineSectors, ...alternativeSectors].map((row) => row.sector).filter((sector): sector is string => Boolean(sector)))];
  const baselineSatisfaction = toNum(baseline.satisfaction_pct);
  const alternativeSatisfaction = toNum(alternative.satisfaction_pct);
  return (
    <section aria-labelledby="scenario-comparison" className="md:col-span-2 rounded-xl border border-[#ffffff1a] bg-[#0D151D] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 id="scenario-comparison" className="font-serif text-2xl text-[#F2F0EA]">Quels arbitrages pour un même climat ?</h3>
          <p className="mt-1 text-sm text-[#AAB6C4]">Simulation fondée sur des hypothèses synthétiques. Les volumes sont exprimés en unités du modèle.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="grid gap-1 text-xs text-[#AAB6C4]">
            Climat
            <select value={climate} onChange={(event) => setSelectedClimate(event.target.value)} className="rounded border border-[#ffffff1a] p-2 text-[#F2F0EA]">
              {climates.map((value) => <option key={value} value={value}>{displayLabel(value)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs text-[#AAB6C4]">
            Politique comparée
            <select value={alternative.policy ?? ''} onChange={(event) => setSelectedPolicy(event.target.value)} className="rounded border border-[#ffffff1a] p-2 text-[#F2F0EA]">
              {alternatives.map((row) => <option key={row.scenario_id} value={row.policy ?? ''}>{displayLabel(row.policy)}</option>)}
            </select>
          </label>
        </div>
      </div>
      {baselineSatisfaction !== null && alternativeSatisfaction !== null && <p className="rounded-lg bg-[#0A1016] px-4 py-3 text-sm text-[#F2F0EA]">Satisfaction de la demande : <strong>{fmtNum(baselineSatisfaction)} % → {fmtNum(alternativeSatisfaction)} %</strong>.</p>}
      <CompactMetricTable
        rows={[
          { metric: 'Demande non satisfaite', baseline: baseline.deficit, alternative: alternative.deficit },
          ...sectors.map((sector) => ({
            metric: 'Allocation · ' + displayLabel(sector),
            baseline: baselineSectors.find((row) => row.sector === sector)?.allocation ?? null,
            alternative: alternativeSectors.find((row) => row.sector === sector)?.allocation ?? null,
          })),
        ]}
        columns={[
          { key: 'metric', label: 'Indicateur' },
          { key: 'baseline', label: 'Référence', numeric: true },
          { key: 'alternative', label: displayLabel(alternative.policy), numeric: true },
        ]}
      />
    </section>
  );
};

type StressLayer = 'spi' | 'ndvi' | 'exposure' | 'drought_snapshot';

const stressLayers = {
  spi: { title: 'Sécheresse', value: 'spi', date: 'month', unit: 'SPI-3', context: 'CHIRPS · précipitations sur trois mois', breaks: [-1.5, -1, 0], colors: ['#FB7185', '#FB923C', '#FCD34D', '#5EEAD4'] },
  ndvi: { title: 'Végétation', value: 'ndvi_mean', date: 'period', unit: 'NDVI', context: 'MODIS · indice moyen de végétation', breaks: [0.2, 0.4, 0.6], colors: ['#D97757', '#FCD34D', '#86EFAC', '#22C55E'] },
  exposure: { title: 'Inondation', value: 'exposed_pct', date: 'period', unit: '%', context: 'Janvier · exposition des cultures temporaires · masque candidat', breaks: [1, 5, 10], colors: ['#93C5FD', '#60A5FA', '#8B5CF6', '#E879F9'] },
  drought_snapshot: { title: 'Risque de sécheresse', value: 'platt', date: 'target_month', unit: '%', context: 'Probabilité calibrée · modèle hydro · horizon d’un mois', breaks: [0.25, 0.5, 0.75], colors: ['#5EEAD4', '#FCD34D', '#FB923C', '#FB7185'] },
} satisfies Record<StressLayer, { title: string; value: string; date: string; unit: string; context: string; breaks: number[]; colors: string[] }>;

async function fetchStressRows(layer: StressLayer, signal: AbortSignal) {
  async function page(territory?: string, offset = 0, limit = 2000) {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (territory) params.set('territory_id', territory);
    const response = await fetch('/api/wa-mvp/views/' + layer + '?' + params, { signal });
    if (!response.ok) throw new Error(String(response.status));
    return response.json() as Promise<WaViewDataPayload>;
  }
  if (layer === 'spi') {
    const slices = await Promise.all(provinces.map(async ({ code }) => {
      const first = await page(code, 0, 1);
      return page(code, Math.max(0, (first.total_rows ?? 0) - 1000), 1000);
    }));
    return slices.flatMap((part) => part.rows ?? []);
  }
  const first = await page();
  const rows = first.rows ?? [];
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil((first.total_rows ?? 0) / 2000) - 1) },
    (_, i) => page(undefined, (i + 1) * 2000)));
  return [...rows, ...rest.flatMap((part) => part.rows ?? [])];
}

export const WaMvpWorkspaces: React.FC<{
  viewsMeta: WaViewMetaLite[];
  territoryFilter: string;
  onTerritoryFilterChange: (val: string) => void;
  onInspectRawView?: (viewId: string, moduleId: string) => void;
}> = ({ viewsMeta, territoryFilter, onTerritoryFilterChange, onInspectRawView }) => {
  const [activeWs, setActiveWs] = useState<WorkspaceId>('pulse');
  const [pulseOverlay, setPulseOverlay] = useState<StressLayer>('spi');
  const [basemap, setBasemap] = useState<RealBasemapStyle>('dark');
  const [dataMap, setDataMap] = useState<Record<string, WaViewDataPayload>>({});
  const [failedViews, setFailedViews] = useState<string[]>([]);
  const [loadingMap, setLoadingMap] = useState<Record<string, boolean>>({});
  const [selectedHydroPointId, setSelectedHydroPointId] = useState<string | null>(null);

  const [stressResult, setStressResult] = useState<{ layer: StressLayer; rows: MetricRow[] | null }>();
  const stress = stressLayers[pulseOverlay];
  const stressRows = stressResult?.layer === pulseOverlay ? stressResult.rows : undefined;
  useEffect(() => {
    if (activeWs !== 'pulse') return;
    const controller = new AbortController();
    fetchStressRows(pulseOverlay, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setStressResult({ layer: pulseOverlay, rows }); })
      .catch(() => { if (!controller.signal.aborted) setStressResult({ layer: pulseOverlay, rows: null }); });
    return () => controller.abort();
  }, [activeWs, pulseOverlay]);

  const stressSnapshot = useMemo(() => {
    const values = (stressRows ?? []).filter((row) => row[stress.date] && toNum(row[stress.value]) !== null && (
      pulseOverlay === 'spi' ? row.horizon === '3' && row.source_id === 'chirps_v3_rnl'
        : pulseOverlay === 'ndvi' ? row.dataset === 'modis'
        : pulseOverlay === 'exposure' ? row.band === 'candidate' && row.period === 'jan' && row.reference === 'N_WC_any_season_temporarycrops.tif'
        : row.mode === 'hydro' && row.horizon === '1'
    ));
    const latest = values.reduce((date, row) => row[stress.date]! > date ? row[stress.date]! : date, '');
    const colorByProvince: Partial<Record<(typeof PROVINCES)[number]['id'], RealMapProvinceStyle>> = {};
    const entries = PROVINCES.map(({ id, name }) => {
      const code = territoryIds[id].replace('ma:', '');
      const row = values.find((entry) => entry[stress.date] === latest && (pulseOverlay === 'ndvi'
        ? entry.province_code === code.replace(/^0|\./g, '') : entry.territory_id === code));
      const value = row ? toNum(row[stress.value]) : null;
      const color = value === null ? '#64748B' : stress.colors[stress.breaks.filter((limit) => value >= limit).length];
      const displayed = value === null ? '—' : fmtNum(pulseOverlay === 'drought_snapshot' ? value * 100 : value) + (stress.unit === '%' ? ' %' : '');
      colorByProvince[id] = { fillColor: color, fillOpacity: value === null ? 0.2 : 0.58, label: displayed };
      return { code, name, color, displayed };
    });
    return { latest, entries, colorByProvince };
  }, [pulseOverlay, stress, stressRows]);

  const wsDef = WORKSPACES.find((w) => w.id === activeWs) ?? WORKSPACES[0];
  const metaById = useMemo(
    () => Object.fromEntries(viewsMeta.map((v) => [v.view_id, v])),
    [viewsMeta]
  );

  useEffect(() => {
    const controller = new AbortController();
    const toFetch = wsDef.views.filter((vid) => metaById[vid]?.available !== false);

    setDataMap({});
    setLoadingMap({});
    setFailedViews([]);
    toFetch.forEach((vid) => {
      setLoadingMap((prev) => ({ ...prev, [vid]: true }));
      const fetchPage = async (offset: number) => {
        const limit = localTerritoryViews.has(vid) || regionalSeriesViews.has(vid) || ['reservoir_surface', 'hydro_forecast'].includes(vid) ? 1000 : 200;
        const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
        const territory = territoryFilter || (vid === 'climate_monthly' && activeWs === 'pulse'
          ? '01.227'
          : regionalSeriesViews.has(vid) ? '01' : '');
        if (territory && !unfilteredViews.has(vid) && !localTerritoryViews.has(vid)) params.set('territory_id', territory);
        const res = await fetch('/api/wa-mvp/views/' + encodeURIComponent(vid) + '?' + params, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<WaViewDataPayload>;
      };
      fetchPage(0)
        .then(async (payload) => {
          if ((localTerritoryViews.has(vid) || regionalSeriesViews.has(vid)) && payload.rows?.length) {
            const pageSize = payload.rows.length;
            const offsets = Array.from({ length: Math.max(0, Math.ceil((payload.total_rows ?? pageSize) / pageSize) - 1) }, (_, i) => (i + 1) * pageSize);
            const pages = await Promise.all(offsets.map(fetchPage));
            const rows = [...payload.rows, ...pages.flatMap((page) => page.rows ?? [])];
            payload.rows = territoryFilter && localTerritoryViews.has(vid) ? rows.filter((row) => vid === 'ndvi'
              ? row.province_code === territoryFilter.replace(/^0|\./g, '')
              : row.territory_code === yieldProvinceCodes[territoryFilter]) : rows;
            payload.total_rows = payload.rows.length;
          }
          if (!controller.signal.aborted) {
            setDataMap((prev) => ({ ...prev, [vid]: payload }));
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailedViews((prev) => [...prev, vid]);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoadingMap((prev) => ({ ...prev, [vid]: false }));
          }
        });
    });

    return () => controller.abort();
  }, [wsDef, territoryFilter, metaById]);

  const pulseMarkers = useMemo<RealMapMarker[]>(() => {
    const pts = dataMap['hydro_points']?.geojson?.features ?? [];
    return pts
      .filter((f) => f.geometry?.type === 'Point')
      .slice(0, 250)
      .map((f, i) => {
        const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates;
        const props = (f.properties ?? {}) as Record<string, unknown>;
        const pid = String(props.point_id ?? props.id ?? i);
        return {
          id: `pulse-pt-${pid}-${i}`,
          latLng: [lat, lng],
          color: '#38BDF8',
          radiusPx: 4,
          tooltip: `Station ${pid}`,
        };
      });
  }, [dataMap]);

  const hydroForecastMarkers = useMemo<RealMapMarker[]>(() => {
    const features = dataMap.hydro_points?.geojson?.features ?? [];
    return features.flatMap((feature, index) => {
      if (feature.geometry?.type !== 'Point') return [];
      const [longitude, latitude] = feature.geometry.coordinates;
      const properties = (feature.properties ?? {}) as Record<string, unknown>;
      const pointId = String(properties.point_id ?? '');
      if (!pointId) return [];
      const isSelected = pointId === selectedHydroPointId;
      return [{
        id: `efas-location-${pointId}-${index}`,
        latLng: [latitude, longitude] as [number, number],
        color: isSelected ? '#FBBF24' : '#38BDF8',
        strokeColor: isSelected ? '#FEF3C7' : '#0A1016',
        radiusPx: isSelected ? 8 : 3,
        isSelected,
        tooltip: `EFAS ${pointId} · position de grille approximative`,
        onClick: () => setSelectedHydroPointId(pointId),
      }];
    });
  }, [dataMap.hydro_points, selectedHydroPointId]);

  const renderCardHeader = (viewId: string, title: string, subtitle?: string) => {
    const meta = metaById[viewId];
    const payload = dataMap[viewId];
    const isLoading = loadingMap[viewId];
    return (
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5 mb-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#F2F0EA]">{title}</h3>
            {failedViews.includes(viewId) && <span className="text-[10px] text-amber-800">Chargement impossible</span>}
            {isLoading && <span className="text-[10px] text-[#9BA9BA]">Chargement…</span>}
          </div>
          {(onInspectRawView && subtitle || payload?.total_rows != null && payload.rows && payload.total_rows > payload.rows.length) && (
            <p className="text-xs text-[#AAB6C4]">
              {onInspectRawView && subtitle}
              {payload?.total_rows != null && payload.rows && payload.total_rows > payload.rows.length && (
                <span className="block">Extrait : {fmtNum(payload.rows.length, 0)} sur {fmtNum(payload.total_rows, 0)} lignes</span>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <QualityBadge rows={payload?.rows} />
          {meta && onInspectRawView && (
            <button
              onClick={() => onInspectRawView(viewId, meta.module)}
              title="Ouvrir dans l'explorateur brut"
              className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md border border-[#ffffff1a] text-[#5EEAD4] hover:bg-[#18232E]"
            >
              <span>{meta.module}</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderFeaturedHeader = (viewId: string, title: string, subtitle?: string) => {
    const meta = metaById[viewId];
    const payload = dataMap[viewId];
    const isLoading = loadingMap[viewId];
    return (
      <div className="mb-3 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="text-sm font-semibold text-[#F2F0EA]">{title}</h3>
          {isLoading && <span className="text-[10px] text-[#9BA9BA]">Chargement…</span>}
          {failedViews.includes(viewId) && <span className="text-[10px] text-amber-300">Chargement impossible</span>}
          <QualityBadge rows={payload?.rows} />
        </div>
        {(subtitle || payload?.total_rows != null && payload.rows && payload.total_rows > payload.rows.length) && (
          <p className="text-xs text-[#AAB6C4]">
            {subtitle}
            {payload?.total_rows != null && payload.rows && payload.total_rows > payload.rows.length && (
              <span className="ml-1">· Extrait : {fmtNum(payload.rows.length, 0)} sur {fmtNum(payload.total_rows, 0)} lignes</span>
            )}
          </p>
        )}
        {meta && onInspectRawView && <button onClick={() => onInspectRawView(viewId, meta.module)} className="text-[11px] text-[#5EEAD4] hover:underline">Voir les données sources ↗</button>}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap gap-2" aria-label="Eau et agriculture">
        {WORKSPACES.map((ws) => (
          <button
            key={ws.id}
            type="button"
            aria-pressed={ws.id === activeWs}
            onClick={() => setActiveWs(ws.id)}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5 aria-pressed:border-[#5EEAD4]/40 aria-pressed:bg-[#0F5C5E]/35 aria-pressed:text-[#5EEAD4]"
          >
            {ws.icon}{ws.title}
          </button>
        ))}
      </nav>

      {/* Active Workspace Banner */}
      <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl text-[#F2F0EA]">{wsDef.title}</h2>
          <p className="text-xs text-[#AAB6C4]">{wsDef.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="workspace-territory" className="text-xs text-[#AAB6C4]">Province ou préfecture</label>
          <select
            id="workspace-territory"
            value={territoryFilter}
            onChange={(e) => onTerritoryFilterChange(e.target.value)}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-[#ffffff1a] bg-[#0A1016] text-[#F2F0EA]"
          >
            <option value="">Ensemble des territoires</option>
            {provinces.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
      </div>

      {/* Workspace 1: Situation territoriale */}
      {activeWs === 'pulse' && (
        <div className="space-y-4">
          <section aria-labelledby="water-signals" className="space-y-3">
            <h3 id="water-signals" className="font-serif text-xl">Les derniers signaux</h3>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              <article className="min-w-0 rounded-xl border border-white/10 bg-[#0D151D] p-4">
                {renderCardHeader('spi', 'Déficit de précipitations')}
                <MiniLineChart rows={dataMap.spi?.rows ?? []} xKey="month" yKey="spi"
                  seriesKeys="territory_id horizon" label="Indice SPI" />
              </article>
              <article className="min-w-0 rounded-xl border border-white/10 bg-[#0D151D] p-4">
                {renderCardHeader('ndvi', 'État de la végétation')}
                <MiniLineChart rows={dataMap.ndvi?.rows ?? []} xKey="period" yKey="ndvi_mean"
                  seriesKeys="province_code dataset" label="Indice NDVI" color="#86EFAC" />
              </article>
              <article className="min-w-0 rounded-xl border border-white/10 bg-[#0D151D] p-4">
                {renderCardHeader('stock_candidates', 'Remplissage des barrages', 'Périmètre du bulletin · valeurs OCR à vérifier')}
                <MiniLineChart rows={dataMap.stock_candidates?.rows ?? []} xKey="period" yKey="fill_recomputed_pct"
                  label="Remplissage (%)" color="#7DD3FC" />
              </article>
            </div>
          </section>
          <TerritorialBriefing
            territory={territoryFilter || '01.227'}
            water={dataMap.water_proxies?.rows ?? []}
            climate={dataMap.climate_monthly?.rows ?? []}
            vegetation={dataMap.ndvi?.rows ?? []}
            loading={Boolean(loadingMap.water_proxies || loadingMap.climate_monthly || loadingMap.ndvi)}
            onOpenAgro={() => {
              onTerritoryFilterChange(territoryFilter || '01.227');
              setActiveWs('agro');
            }}
          />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F2F0EA]">
                  Carte Territoriale &amp; Stations Hydrologiques
                </h3>
                <p className="text-xs text-[#AAB6C4]">
                  Limites administratives et points hydrologiques EFAS
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(['dark', 'terrain', 'satellite'] as const).map((b) => (
                  <button
                    key={{ dark: 'Sombre', terrain: 'Clair', satellite: 'Satellite' }[b]}
                    onClick={() => setBasemap(b)}
                    className={`text-[11px] px-2 py-1 rounded border ${
                      basemap === b
                        ? 'bg-[#0F5C5E] text-white border-[#0F5C5E]'
                        : 'bg-[#0D151D] text-[#AAB6C4] border-[#ffffff1a]'
                    }`}
                  >
                    {{ dark: 'Sombre', terrain: 'Clair', satellite: 'Satellite' }[b]}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-[420px] rounded-lg overflow-hidden border border-[#ffffff1a]">
              <RealLeafletMap
                zoomedProvince={null}
                onSelectProvince={(id) => onTerritoryFilterChange(territoryIds[id].replace('ma:', ''))}
                provinceStyles={stressSnapshot.colorByProvince}
                basemapStyle={basemap}
                onChangeBasemapStyle={setBasemap}
                markers={pulseMarkers}
              />
            </div>
          </div>

          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F2F0EA]">Carte du stress territorial</h3>
              <Layers className="w-4 h-4 text-[#5EEAD4]" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['spi', 'Sécheresse'],
                  ['ndvi', 'Végétation'],
                  ['exposure', 'Inondation'],
                  ['drought_snapshot', 'Risque de sécheresse'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={pulseOverlay === id}
                  onClick={() => setPulseOverlay(id)}
                  className={`text-xs px-2.5 py-1.5 rounded-lg border text-left ${
                    pulseOverlay === id
                      ? 'bg-[#0F5C5E]/10 border-[#0F5C5E] text-[#5EEAD4] font-medium'
                      : 'border-[#ffffff1a] text-[#AAB6C4]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              <p className="text-xs text-[#AAB6C4]">
                {stress.context}{stressSnapshot.latest && ' · ' + (pulseOverlay === 'exposure' ? 'janvier' : displayLabel(stressSnapshot.latest))}
              </p>
              {stressRows === undefined ? <p role="status" className="text-xs">Chargement de la carte…</p>
                : !stressRows || !stressSnapshot.latest ? <p role="status" className="text-xs">Valeurs cartographiques indisponibles.</p>
                : <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {stressSnapshot.entries.map(({ code, name, color, displayed }) => (
                    <li key={code}>
                      <button type="button" aria-pressed={territoryFilter === code}
                        onClick={() => onTerritoryFilterChange(code)}
                        className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-white/5 aria-pressed:bg-white/10">
                        <i className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                        <span className="truncate">{name}</span><strong className="ml-auto shrink-0">{displayed}</strong>
                      </button>
                    </li>
                  ))}
                </ul>}
              <div className="grid grid-cols-4 gap-1 text-[10px] text-[#AAB6C4]" aria-label="Échelle de la carte">
                {stress.colors.map((color, index) => {
                  const label = (value: number) => fmtNum(pulseOverlay === 'drought_snapshot' ? value * 100 : value) + (stress.unit === '%' ? '%' : '');
                  const interval = index === 0 ? '< ' + label(stress.breaks[0])
                    : index === stress.breaks.length ? '≥ ' + label(stress.breaks[index - 1])
                    : label(stress.breaks[index - 1]) + ' à < ' + label(stress.breaks[index]);
                  return <div key={color}><span className="mb-1 block h-1.5 rounded" style={{ backgroundColor: color }} />{interval}</div>;
                })}
              </div>
              <p className="text-[11px] text-[#AAB6C4]">Gris · valeur indisponible pour la période affichée.</p>
            </div>

            {pulseOverlay === 'spi' && (
              <MiniLineChart
                rows={dataMap['spi']?.rows ?? []}
                xKey="month"
                yKey="spi"
                seriesKeys="territory_id horizon"
                label="Indice SPI"
              />
            )}
            {pulseOverlay === 'ndvi' && (
              <MiniLineChart
                rows={dataMap['ndvi']?.rows ?? []}
                xKey="period"
                yKey="ndvi_mean"
                seriesKeys="province_code dataset"
                label="NDVI Moyen"
                color="#15803D"
              />
            )}
            {pulseOverlay === 'exposure' && (
              <MiniBarList
                rows={dataMap['exposure']?.rows ?? []}
                labelKey="name"
                valueKey="exposed_pct"
              contextKeys="period band"
                unit="%"
                color="#B45309"
              />
            )}
            {pulseOverlay === 'drought_snapshot' && (
              <MiniBarList
                rows={dataMap['drought_snapshot']?.rows ?? []}
                labelKey="territory_id"
                valueKey="platt"
              contextKeys="mode horizon target_month"
                color="#C2410C"
              />
            )}
          </div>
          </div>
        </div>
      )}

      {/* Workspace 2: Climat et barrages */}
      {activeWs === 'hydro' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#ffffff1a] bg-gradient-to-br from-[#122329] via-[#0D151D] to-[#0D151D] p-5 sm:p-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#5EEAD4]">Pluie · eau stockée · débits</p>
                <h3 className="mt-1 font-serif text-2xl text-[#F2F0EA]">Le climat se traduit-il dans les réserves ?</h3>
              </div>
              <p className="max-w-md text-xs leading-relaxed text-[#AAB6C4]">Comparez les anomalies de pluie aux surfaces en eau observées. Les séries de remplissage issues du bulletin restent indicatives tant que l’OCR n’est pas validé.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
              <article className="rounded-xl border border-white/10 bg-[#0A1016]/70 p-4 xl:col-span-3">
                {renderFeaturedHeader('climate_monthly', 'Anomalies climatiques mensuelles', 'Évolution des variables climatiques · P1')}
                <MiniLineChart
                  rows={dataMap['climate_monthly']?.rows ?? []}
                  xKey="month"
                  yKey="anomaly"
                  seriesKeys="territory_id variable_id unit source_id"
                  label="Anomalie climatique"
                />
              </article>
              <div className="space-y-4 xl:col-span-2">
                <article className="rounded-xl border border-white/10 bg-[#0A1016]/70 p-4">
                  {renderFeaturedHeader('stock_candidates', 'Remplissage des barrages', 'Bulletin · valeur indicative, OCR à vérifier')}
                  <MiniLineChart
                    rows={dataMap['stock_candidates']?.rows ?? []}
                    xKey="period"
                    yKey="fill_recomputed_pct"
                    label="Remplissage indicatif (%)"
                    color="#7DD3FC"
                  />
                </article>
                <article className="rounded-xl border border-white/10 bg-[#0A1016]/70 p-4">
                  {renderFeaturedHeader('reservoir_surface', 'Surface en eau observée', 'Optique et radar · estimation satellite · P6')}
                  <MiniLineChart
                    rows={dataMap['reservoir_surface']?.rows ?? []}
                    xKey="period_start"
                    yKey="surface_km2"
                    seriesKeys="name"
                    label="Surface en eau (km²)"
                    color="#38BDF8"
                  />
                </article>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#ffffff1a] bg-[#0D151D] p-4">
              {renderCardHeader('hydro_forecast', 'Prévision hydrologique EFAS', 'Points de grille · rétrospective · intervalle à 90 %')}
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
                <MiniLineChart
                  rows={dataMap.hydro_forecast?.rows ?? []}
                  xKey="target"
                  yKey="predicted_m3s"
                  seriesKeys="point_id origin"
                  lowerKey="lower90_m3s"
                  upperKey="upper90_m3s"
                  label="Débit prévu (m³/s)"
                  color="#0284C7"
                  onActiveSeriesRowChange={(row) => setSelectedHydroPointId(row?.point_id ?? null)}
                  selectedSeriesIdKey="point_id"
                  selectedSeriesId={selectedHydroPointId}
                  onSelectedSeriesIdChange={setSelectedHydroPointId}
                />
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#F2F0EA]">Localisation du point sélectionné</span>
                    <span className="text-[#FBBF24]">● EFAS {selectedHydroPointId ?? '—'}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#AAB6C4]">Point de grille EFAS · position géographique indicative, ce n’est pas une station hydrométrique vérifiée.</p>
                  <div className="h-52 overflow-hidden rounded-lg border border-white/10">
                    <RealLeafletMap
                      zoomedProvince={null}
                      onSelectProvince={(id) => onTerritoryFilterChange(territoryIds[id].replace('ma:', ''))}
                      basemapStyle={basemap}
                      onChangeBasemapStyle={setBasemap}
                      markers={hydroForecastMarkers}
                      heightClass="h-full"
                      ariaLabel="Localisation indicative des points de grille EFAS"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-[#ffffff1a] bg-[#0D151D] p-4">
            {renderCardHeader('climate_trends', 'Tendance climatique par territoire', 'P1 · estimation historique, 1981–2025')}
            <ClimateTrendsPanel rows={dataMap.climate_trends?.rows ?? []} />
          </div>
        </div>
      )}

      {/* Workspace 3: Agriculture et rendements */}
      {activeWs === 'agro' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('ndvi', 'Évolution de la végétation', 'NDVI moyen · série mensuelle · couverture et validation affichées avec la source')}
            <MiniLineChart
              rows={dataMap['ndvi']?.rows ?? []}
              xKey="period"
              yKey="ndvi_mean"
              seriesKeys="province_code dataset"
              chartHeight="h-48"
              label="NDVI moyen"
              color="#15803D"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('climate_lags', 'Pluie et végétation : décalages associés', 'Corrélation exploratoire de Pearson · les valeurs négatives et positives sont comparées autour de zéro')}
            <MiniBarList
              rows={dataMap['climate_lags']?.rows ?? []}
              labelKey="variable"
              valueKey="pearson_r"
              contextKeys="territory_id lag_months"
              color="#0F5C5E"
              diverging
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('yield_nowcast', 'Rendement estimé par culture', 'Prévision expérimentale · choisissez le territoire, la période et les paramètres du modèle')}
            <YieldForecastPanel rows={dataMap['yield_nowcast']?.rows ?? []} />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('annual_stress', 'Part de l’année en stress', 'Fréquence annuelle du stress végétal par territoire · 0 à 100 %')}
            <MiniBarList
              rows={dataMap['annual_stress']?.rows ?? []}
              labelKey="year"
              valueKey="stress_share"
              timeOrder
              scale={100}
              unit=" %"
              contextKeys="territory_id"
              color="#C2410C"
            />
          </div>
          <div className="md:col-span-2 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('classification', 'Performance Classification Cultures', 'P5 · classification (macro_f1, balanced_accuracy)')}
            <CompactMetricTable
              rows={dataMap['classification']?.rows ?? []}
              columns={[
                { key: 'model', label: 'Modèle' },
                { key: 'n', label: 'N', numeric: true },
                { key: 'macro_f1', label: 'Macro F1', numeric: true },
                { key: 'balanced_accuracy', label: 'Exactitude équilibrée', numeric: true },
                { key: 'status', label: 'Statut' },
              ]}
            />
          </div>
        </div>
      )}

      {/* Workspace 4: Sécheresse et inondations */}
      {activeWs === 'risk' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('exposure', 'Exposition aux Inondations', 'P3 · exposure')}
            <MiniBarList
              rows={dataMap['exposure']?.rows ?? []}
              labelKey="name"
              valueKey="exposed_pct"
              contextKeys="period band"
              unit="%"
              color="#B45309"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('recovery', 'Courbe de Récupération Sécheresse (KM)', 'P4 · recovery')}
            <MiniLineChart
              rows={dataMap['recovery']?.rows ?? []}
              xKey="duration_months"
              yKey="recovery"
                seriesKeys="territory_id horizon"
              label="Probabilité de récupération"
              color="#0F5C5E"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('reliability', 'Calibration du Modèle Sécheresse', 'P4 · reliability')}
            <MiniLineChart
              rows={dataMap['reliability']?.rows ?? []}
              xKey="mean_probability"
              yKey="event_rate"
                seriesKeys="mode horizon method"
              label="Taux observé vs Probabilité"
              color="#7C3AED"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('flood_masks', 'Sensibilité des Masques (Candidate vs Strict)', 'P3 · flood_masks')}
            <MiniBarList
              rows={dataMap['flood_masks']?.rows ?? []}
              labelKey="date"
              valueKey="candidate_minus_strict_ha"
              timeOrder
              contextKeys="territory_id"
              unit=" ha"
              color="#0284C7"
            />
          </div>
          <div className="md:col-span-2 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('flood_transitions', 'Transitions Inondation (Jan → Fév)', 'P3 · flood_transitions')}
            <CompactMetricTable
              rows={dataMap['flood_transitions']?.rows ?? []}
              columns={[
                { key: 'name', label: 'Territoire' },
                { key: 'flood_geography', label: 'Niveau territorial' },
                { key: 'band', label: 'Masque' },
                { key: 'jan_detected_ha', label: 'Jan (ha)', numeric: true },
                { key: 'feb_detected_ha', label: 'Fév (ha)', numeric: true },
                { key: 'both_ha', label: 'Persistant (ha)', numeric: true },
                { key: 'change_pct_jan', label: 'Variation (%)', numeric: true },
              ]}
            />
          </div>
        </div>
      )}

      {/* Workspace 5: Bilan et allocation de l’eau */}
      {activeWs === 'policy' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ScenarioComparison
            scenarios={dataMap.policy_scenarios?.rows ?? []}
            allocations={dataMap.policy_allocations?.rows ?? []}
          />
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('policy_allocations', 'Allocations Sectorielles', 'P9 · policy_allocations')}
            <MiniBarList
              rows={dataMap['policy_allocations']?.rows ?? []}
              labelKey="sector"
              valueKey="allocation"
              groupKey="scenario_id"
              groupLabelKeys="climate policy"
              groupLabel="Scénario"
              unit=" unités du modèle"
              color="#0F5C5E"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('policy_sensitivity', 'Sensibilité Satisfaction vs Offre', 'P9 · policy_sensitivity')}
            <MiniLineChart
              rows={dataMap['policy_sensitivity']?.rows ?? []}
              xKey="supply"
              yKey="satisfaction_pct"
                seriesKeys="saving reuse"
              label="Satisfaction (%)"
              color="#15803D"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('water_proxies', 'Pluie moins évapotranspiration réelle', 'P7 · water_proxies')}
            <MiniBarList
              rows={dataMap['water_proxies']?.rows ?? []}
              labelKey="year"
              valueKey="rain_minus_eta_mm"
              groupKey="territory_id"
              groupLabel="Territoire"
              timeOrder
              diverging
              unit=" mm"
              color="#0284C7"
            />
          </div>
          <div className="bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('investment_portfolio', 'Portefeuille d’Investissements (MDH)', 'P7 · investment_portfolio')}
            <MiniBarList
              rows={dataMap['investment_portfolio']?.rows ?? []}
              labelKey="sector"
              valueKey="total_cost_mdh"
              contextKeys="project_status"
              unit=" MDH"
              color="#B45309"
            />
          </div>
          <div className="md:col-span-2 bg-[#0D151D] border border-[#ffffff1a] rounded-xl p-4">
            {renderCardHeader('policy_scenarios', 'Comparaison des Scénarios Politiques', 'P9 · policy_scenarios')}
            <CompactMetricTable
              rows={dataMap['policy_scenarios']?.rows ?? []}
              columns={[
                { key: 'climate', label: 'Climat' },
                { key: 'policy', label: 'Politique' },
                { key: 'satisfaction_pct', label: 'Satisfaction (%)', numeric: true },
                { key: 'deficit', label: 'Déficit', numeric: true },
              ]}
            />
          </div>
        </div>
      )}

      {/* Guardrail footer */}
      <div className="flex items-center gap-2 text-xs text-[#AAB6C4] bg-[#0A1016] border border-[#ffffff1a] rounded-lg px-3.5 py-2.5">
        <Activity className="w-4 h-4 text-[#5EEAD4] shrink-0" />
        <span>
          Le filtre s’applique aux données disponibles par province ou préfecture. Les résultats régionaux et les simulations conservent leur périmètre.
        </span>
      </div>
    </div>
  );
};
