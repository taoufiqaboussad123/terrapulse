import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { PROVINCES, type ProvinceId } from '../data/ttaData';
import { growthUrl, useTerritorialResults, type GrowthResponse } from '../hooks/useTerritorialResults';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import { territoryIds } from './RealLeafletMap';

interface TerritorialChallengesSectionProps {
  onOpenProvince: (province: ProvinceId) => void;
  onInspectInHealthMap: (opts: { communeId?: string; facilityId?: string }) => void;
  onInspectInEducationMap: (opts: { communeId?: string }) => void;
  onInspectInBuildingsMap: (opts: { communeId?: string }) => void;
}

interface AccessRow {
  geo_id: string;
  name: string;
  population_worldpop_2025: number | null;
  population_beyond_30min_primary_care: number | null;
  population_beyond_30min_walk_school: number | null;
  health_primary_time_median_min: number | null;
  school_any_time_median_min: number | null;
  school_roster_located_share: number | null;
  school_distance_reliable: boolean | null;
}

interface WaterRow {
  geo_id: string;
  name_fr: string;
  population_2024: number | null;
  piped_water_2014_pct: number | null;
}

const domains = ['Santé', 'Éducation', 'Eau', 'Bâti', 'Registre scolaire'] as const;
type Domain = typeof domains[number];

interface Spot {
  id: string;
  domain: Domain;
  name: string;
  provinceCode: string;
  metric: number;
  unit: string;
  indicator: string;
  kind: string;
  source: string;
  details: string[];
}

const betterLow = (domain: Domain) => domain === 'Eau' || domain === 'Registre scolaire';

function ranked(rows: Spot[], domain: Domain) {
  return rows
    .filter((row) => row.domain === domain)
    .sort((a, b) => (betterLow(domain) ? a.metric - b.metric : b.metric - a.metric) || a.name.localeCompare(b.name, 'fr'));
}

function spot(row: { geo_id: string }, domain: Domain, fields: Omit<Spot, 'id' | 'domain' | 'provinceCode'>): Spot {
  const provinceCode = row.geo_id.split('.').slice(0, 2).join('.');
  return { ...fields, id: domain + ':' + row.geo_id, domain, provinceCode };
}

function optionalMetric(value: number | null, label: string, unit: string) {
  return value == null ? [] : [label + ' : ' + formatNumberFr(value, 1) + ' ' + unit + '.'];
}

export function TerritorialChallengesSection({
  onOpenProvince,
  onInspectInHealthMap,
  onInspectInEducationMap,
  onInspectInBuildingsMap,
}: TerritorialChallengesSectionProps) {
  const [domain, setDomain] = useState<Domain | 'Tous'>('Tous');
  const [selectedId, setSelectedId] = useState('');
  const access = useTerritorialResults<{ communes: AccessRow[]; population_source: string }>(
    '/api/access/communes?geometry=false&indicators=population_worldpop_2025,population_beyond_30min_primary_care,population_beyond_30min_walk_school,health_primary_time_median_min,school_any_time_median_min,school_roster_located_share,school_distance_reliable',
  );
  const water = useTerritorialResults<{ communes: WaterRow[] }>('/api/water-needs/communes');
  const growth = useTerritorialResults<GrowthResponse>(growthUrl('commune', '2030'));
  const rows: Spot[] = [];

  for (const row of access.data?.communes ?? []) {
    const population = optionalMetric(row.population_worldpop_2025, 'Population totale estimée (2025)', 'résidents');
    const source = 'Modèle d’accès Terrapulse · ' + (access.data?.population_source ?? 'WorldPop 2025');
    if (row.population_beyond_30min_primary_care != null && row.population_beyond_30min_primary_care > 0) {
      rows.push(spot(row, 'Santé', {
        name: row.name, metric: row.population_beyond_30min_primary_care, unit: 'résidents estimés',
        indicator: 'À plus de 30 min en voiture des soins primaires',
        kind: 'Accessibilité modélisée', source,
        details: [
          ...population,
          ...optionalMetric(row.health_primary_time_median_min, 'Temps de trajet médian', 'min'),
          'Les temps de trajet sont théoriques.',
        ],
      }));
    }
    if (row.school_distance_reliable === true && row.population_beyond_30min_walk_school != null && row.population_beyond_30min_walk_school > 0) {
      rows.push(spot(row, 'Éducation', {
        name: row.name, metric: row.population_beyond_30min_walk_school, unit: 'résidents estimés',
        indicator: 'À plus de 30 min à pied d’une école cartographiée',
        kind: 'Accessibilité modélisée', source,
        details: [
          ...population,
          ...optionalMetric(row.school_any_time_median_min, 'Temps de marche médian', 'min'),
          'Le classement utilise les communes où la géolocalisation des écoles est jugée suffisamment fiable.',
        ],
      }));
    }
    if (row.school_roster_located_share != null && row.school_roster_located_share < 100) {
      rows.push(spot(row, 'Registre scolaire', {
        name: row.name, metric: row.school_roster_located_share, unit: '%',
        indicator: 'Part des fiches scolaires géolocalisées',
        kind: 'Couverture du registre', source: 'Registre scolaire 2025 · Indicateurs de couverture Terrapulse',
        details: ['Une faible couverture signale une lacune de cartographie. Les fiches sans coordonnées peuvent correspondre à des écoles en service.'],
      }));
    }
  }

  for (const row of water.data?.communes ?? []) {
    if (row.piped_water_2014_pct == null) continue;
    rows.push(spot(row, 'Eau', {
      name: row.name_fr, metric: row.piped_water_2014_pct, unit: '%',
      indicator: 'Accès à l’eau courante en 2014',
      kind: 'Indicateur recensé', source: 'HCP · RGPH 2014 (accès à l’eau) et RGPH 2024 (population)',
      details: [
        ...optionalMetric(row.population_2024, 'Population recensée en 2024', 'habitants'),
        'La part affichée correspond au recensement de 2014.',
      ],
    }));
  }

  for (const row of growth.data?.outlook ?? []) {
    if (row.green_at_risk_ha == null || row.green_at_risk_ha <= 0) continue;
    rows.push(spot(row, 'Bâti', {
      name: row.name, metric: row.green_at_risk_ha, unit: 'ha',
      indicator: 'Terres végétalisées potentiellement exposées en 2030',
      kind: 'Scénario de tendance', source: growth.data?.source ?? 'GHSL · Overture · ESA WorldCover',
      details: [
        ...optionalMetric(row.cropland_at_risk_ha, 'Dont terres cultivées', 'ha'),
        ...optionalMetric(row.new_urban_ha, 'Surfaces nouvellement urbanisées dans le scénario', 'ha'),
        'Le scénario prolonge le rythme d’urbanisation observé entre 2000 et 2020.',
      ],
    }));
  }

  const result = domain === 'Eau' ? water : domain === 'Bâti' ? growth : access;
  const loading = domain === 'Tous' ? access.loading || water.loading || growth.loading : result.loading;
  const unavailable = domain === 'Tous'
    ? [access, water, growth].some((item) => !item.loading && !item.data)
    : !result.loading && !result.data;
  const visibleRows = domain === 'Tous'
    ? domains.flatMap((name) => ranked(rows, name).slice(0, 1))
    : ranked(rows, domain).slice(0, 6);
  const active = visibleRows.find((row) => row.id === selectedId) ?? visibleRows[0];
  const province = active && PROVINCES.find(({ id }) => territoryIds[id] === active.provinceCode);
  const mapAction = active?.domain === 'Santé' ? { label: 'Carte sanitaire', open: onInspectInHealthMap }
    : active?.domain === 'Éducation' || active?.domain === 'Registre scolaire' ? { label: 'Carte scolaire', open: onInspectInEducationMap }
    : active?.domain === 'Bâti' ? { label: 'Carte du bâti', open: onInspectInBuildingsMap } : undefined;

  return (
    <section aria-labelledby="challenges-heading" className="pt-4 border-t border-[#E2DDD2] space-y-5">
      <div>
        <h2 id="challenges-heading" className="font-serif text-2xl font-medium text-[#1A1917]">
          Zones vulnérables et défis vécus par la population
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-[#5C5952]">
          Sélectionnez un indicateur pour voir les communes les plus concernées et consulter la source, la période et les limites des données.
        </p>
      </div>
      <div role="group" aria-label="Filtrer par domaine" className="flex flex-wrap items-center gap-1 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-lg w-fit">
        {(['Tous', ...domains] as const).map((name) => (
          <button key={name} type="button" aria-pressed={domain === name} onClick={() => { setDomain(name); setSelectedId(''); }}
            className={'rounded-md px-3 py-1.5 text-xs font-medium ' + (domain === name ? 'bg-white text-[#0F5C5E] shadow-sm' : 'text-[#5C5952] hover:bg-white/50')}>
            {name}
          </button>
        ))}
      </div>
      {loading && <p role="status" className="text-xs text-[#5C5952]">Chargement des données territoriales…</p>}
      {unavailable && <p role="status" className="text-xs text-[#9A3412]">{domain === 'Tous' ? 'Certaines sources sont indisponibles.' : 'La source de cet indicateur est indisponible.'}</p>}
      {!loading && !unavailable && !active && <p className="text-sm text-[#5C5952]">Aucun résultat disponible pour cet indicateur.</p>}
      {active && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 overflow-hidden rounded-lg border border-[#E2DDD2] bg-white divide-y divide-[#EAE5DA]">
            {visibleRows.map((row) => (
              <button key={row.id} type="button" aria-pressed={row.id === active.id} onClick={() => setSelectedId(row.id)}
                className={'flex w-full items-start justify-between gap-3 p-4 text-left ' + (row.id === active.id ? 'bg-[#FAF8F4]' : 'hover:bg-[#FAF8F4]')}>
                <span>
                  <span className="block text-xs font-medium text-[#0F5C5E]">{row.domain}</span>
                  <span className="block font-serif text-lg text-[#1A1917]">{row.name}</span>
                  <span className="block text-xs text-[#5C5952]">{row.indicator}</span>
                </span>
                <span className="shrink-0 text-right text-sm font-semibold tabular-nums text-[#1A1917]">
                  {formatNumberFr(row.metric, row.unit === 'résidents estimés' ? 0 : 1)} <span className="block text-xs font-normal text-[#5C5952]">{row.unit}</span>
                </span>
              </button>
            ))}
          </div>
          <article className="lg:col-span-7 rounded-lg border border-[#E2DDD2] bg-white p-5 sm:p-6">
            <div className="text-xs font-medium text-[#0F5C5E]">{active.kind}{province && ' · ' + province.name}</div>
            <h3 className="mt-1 font-serif text-2xl font-medium text-[#1A1917]">{active.name}</h3>
            <p className="mt-3 text-3xl font-semibold tabular-nums text-[#0F5C5E]">
              {active.unit === 'résidents estimés' ? formatIntegerFr(active.metric) : formatNumberFr(active.metric, 1)} <span className="text-base font-medium">{active.unit}</span>
            </p>
            <p className="mt-1 text-sm text-[#1A1917]">{active.indicator}</p>
            <ul className="mt-4 space-y-1.5 text-sm text-[#5C5952]">
              {active.details.map((detail) => <li key={detail}>{detail}</li>)}
            </ul>
            <p className="mt-4 border-t border-[#EAE5DA] pt-3 text-xs text-[#5C5952]">Source : {active.source}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              {mapAction && (
                <button type="button" onClick={() => mapAction.open({})} className="inline-flex items-center gap-2 rounded-md bg-[#0F5C5E] px-3 py-2 text-xs font-medium text-white">
                  {mapAction.label}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {province && (
                <button type="button" onClick={() => onOpenProvince(province.id)} className="rounded-md border border-[#E2DDD2] px-3 py-2 text-xs font-medium text-[#1A1917]">
                  Fiche {province.name}
                </button>
              )}
            </div>
          </article>
        </div>
      )}
    </section>
  );
}
