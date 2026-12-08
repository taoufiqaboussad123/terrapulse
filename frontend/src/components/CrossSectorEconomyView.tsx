import { useEffect, useMemo, useState } from 'react';
import { ForecastDecisionLab } from './ForecastDecisionLab';
import { buildSpatialAllocation, spatialScenario } from '../utils/spatialScenario';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import { PROVINCES, type ProvinceId } from '../data/ttaData';
import { RealLeafletMap, type RealBasemapStyle, type RealMapProvinceStyle } from './RealLeafletMap';

type Row = Record<string, any>;
type ViewId = 'diagnostic' | 'atlas' | 'statistics' | 'outlook' | 'stress-test' | 'policy';
type ApiState = { waterIndicators: Row | null; dams: Row | null; waterNeed: Row | null; access: Row | null; rain: Row | null; errors: string[] };

const views: { id: ViewId; label: string }[] = [
  { id: 'diagnostic', label: 'Diagnostic multisectoriel' },
  { id: 'atlas', label: 'Atlas des interdépendances' },
  { id: 'statistics', label: 'Analyse statistique' },
  { id: 'outlook', label: 'Prévisions et veille' },
  { id: 'stress-test', label: 'Stress-test territorial' },
  { id: 'policy', label: 'Politiques publiques & ODD' },
];

const panel = 'rounded-2xl border border-white/10 bg-[#0D151D] p-4 sm:p-5';
const quiet = 'text-[#AAB6C4]';
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function correlation(points: [number, number][]): number | null {
  if (points.length < 6) return null;
  const meanX = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const meanY = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const numerator = points.reduce((sum, p) => sum + (p[0] - meanX) * (p[1] - meanY), 0);
  const denomX = Math.sqrt(points.reduce((sum, p) => sum + (p[0] - meanX) ** 2, 0));
  const denomY = Math.sqrt(points.reduce((sum, p) => sum + (p[1] - meanY) ** 2, 0));
  return denomX && denomY ? numerator / (denomX * denomY) : null;
}

type AtlasMetric = 'industrial-jobs' | 'health' | 'school';

export function CrossSectorEconomyView({ onOpenMap }: { onOpenMap: () => void }) {
  const { data: economy, loading: economyLoading, error: economyError } = useEconomyPageData();
  const [activeView, setActiveView] = useState<ViewId>('diagnostic');
  const [selectedProvince, setSelectedProvince] = useState('Tanger-Assilah');
  const [api, setApi] = useState<ApiState>({ waterIndicators: null, dams: null, waterNeed: null, access: null, rain: null, errors: [] });
  const [apiLoading, setApiLoading] = useState(true);
  const [newJobs, setNewJobs] = useState(10000);
  const [occupancy, setOccupancy] = useState(1.3);
  const [dieselShock, setDieselShock] = useState(10);
  const [waterLitresPerWorker, setWaterLitresPerWorker] = useState('');
  const [atlasMetric, setAtlasMetric] = useState<AtlasMetric>('industrial-jobs');
  const [basemapStyle, setBasemapStyle] = useState<RealBasemapStyle>('dark');

  useEffect(() => {
    const controller = new AbortController();
    const requests: [keyof Omit<ApiState, 'errors'>, string][] = [
      ['waterIndicators', '/api/water-agriculture/indicators'],
      ['dams', '/api/water-agriculture/dams'],
      ['waterNeed', '/api/water-needs/scenarios?geo_id=ma%3A01'],
      ['access', '/api/access/territories?geo_type=province'],
      ['rain', '/api/water-agriculture/series?geo_id=ma%3A01&kpi_id=CLI_RAIN_ANOMALY_PCT'],
    ];
    Promise.all(requests.map(async ([key, url]) => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`${response.status}`);
        return [key, await response.json(), null] as const;
      } catch (cause) {
        if (controller.signal.aborted) return [key, null, null] as const;
        return [key, null, `${url.split('?')[0]} (${cause instanceof Error ? cause.message : 'erreur'})`] as const;
      }
    })).then((results) => {
      if (controller.signal.aborted) return;
      const next: ApiState = { waterIndicators: null, dams: null, waterNeed: null, access: null, rain: null, errors: [] };
      for (const [key, value, error] of results) { next[key] = value; if (error) next.errors.push(error); }
      setApi(next);
      setApiLoading(false);
    });
    return () => controller.abort();
  }, []);

  const flows = economy?.employeeFlows;
  const accessRows: Row[] = api.access?.territories ?? [];
  const selectedAccess = accessRows.find((row) => normalize(row.name) === normalize(selectedProvince));
  const selectedOrigin = flows?.originByProvince?.find((row: Row) => normalize(row.province) === normalize(selectedProvince));
  const selectedWorkplace = flows?.workplaces?.find((row: Row) => normalize(row.province) === normalize(selectedProvince));
  const selectedIndustry = (economy?.industryPortDiagnostics?.provinces as Row[] | undefined)?.find((row) => normalize(row.province) === normalize(selectedProvince));
  const multivariateModel = economy?.economicRegimesMultivariate as Row | undefined;
  const multivariateCurrent = multivariateModel?.current as Row | undefined;
  const multivariateState = (multivariateModel?.states as Row[] | undefined)?.find((row) => row.id === multivariateCurrent?.state);
  const tangerMedCargo = (economy?.economyAcquiredSignals?.tangerMedQ3 as Row[] | undefined)?.find((row) => row.indicator === 'cargo_throughput');
  const mobilityLatest = economy?.mobilityCostIndex?.latest as Row | undefined;
  const matchedRain = useMemo(() => {
    if (!api.rain?.values || !economy?.economicEngine?.history) return [];
    const rain = (api.rain.values as Row[]).filter((row) => row.kpi_id === 'CLI_RAIN_ANOMALY_PCT' && row.observation_type !== 'simulation' && ['monthly', 'month', 'M'].includes(row.frequency));
    const activity = new Map<string, number>((economy.economicEngine.history as Row[]).map((row) => [row.month, row.index]));
    return rain.map((row) => ({ month: String(row.period_start).slice(0, 7), value: row.value == null ? NaN : Number(row.value), source: row.source_id }))
      .filter((row) => row.source === 'chirps_v3_rnl' && Number.isFinite(row.value) && activity.has(row.month))
      .filter((row, _, rows) => rows.filter(candidate => candidate.month === row.month).length === 1)
      .map((row) => ({ ...row, activity: activity.get(row.month)! }));
  }, [api.rain, economy]);
  const laggedRainStats = useMemo(() => [0, 1, 3, 6].map((lag) => {
    const byMonth = new Map(matchedRain.map((row) => [row.month, row.value]));
    const activityRows = economy?.economicEngine?.history ?? [];
    const activity = new Map<string, number>((activityRows as Row[]).map((row) => [row.month, row.index]));
    const pairs: [number, number][] = [];
    for (const [monthKey, rainValue] of byMonth) {
      const [year, month] = monthKey.split('-').map(Number);
      const date = new Date(Date.UTC(year, month - 1 + lag, 1));
      const activityMonth = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      const activityValue = activity.get(activityMonth);
      if (activityValue !== undefined) pairs.push([rainValue, activityValue]);
    }
    return { lag, n: pairs.length, r: correlation(pairs) };
  }), [matchedRain, economy]);

  const destinations = (flows?.workplaces ?? []) as Row[];
  const spatialAllocations = useMemo(() => buildSpatialAllocation(flows?.communes ?? [], flows?.workplaces ?? []), [flows]);
  const chosenAllocation = spatialAllocations.find(row => normalize(row.province) === normalize(selectedProvince));
  const simulated = chosenAllocation ? spatialScenario(chosenAllocation, newJobs, occupancy) : null;
  const originAllocation = simulated?.origins ?? [];
  const locationComparison = spatialAllocations.map(row => ({ province: row.province, ...spatialScenario(row, newJobs, occupancy) })).sort((a,b) => a.litres-b.litres);
  const diesel = flows?.observed?.dieselRetailSnapshot;
  const extraCarKm = simulated?.carKm ?? 0;
  const extraFuelLitres = simulated?.litres ?? 0;
  const fuelCost = extraFuelLitres * (Number(diesel?.min ?? 0) + Number(diesel?.max ?? 0)) / 2 * dieselShock / 100;
  const waterCoefficient = Number(waterLitresPerWorker);
  const extraWaterM3 = waterLitresPerWorker.trim() && Number.isFinite(waterCoefficient) && waterCoefficient >= 0 ? newJobs * waterCoefficient / 1000 : null;
  const dam = api.dams?.basin;
  const latestRain = (api.rain?.values ?? []).filter((row: Row) => row.kpi_id === 'CLI_RAIN_ANOMALY_PCT' && row.source_id === 'chirps_v3_rnl').sort((a: Row, b: Row) => String(b.period_end).localeCompare(String(a.period_end)))[0];
  const waterTrend = (api.waterNeed?.needs ?? []).filter((row: Row) => row.year === 2030 && row.scenario === 'trend')[0];
  const waterHigh = (api.waterNeed?.needs ?? []).filter((row: Row) => row.year === 2030 && row.scenario === 'rising_use')[0];
  const statusCount = 1 + [api.access, api.dams, api.waterNeed, api.rain, api.waterIndicators].filter(Boolean).length;
  const metricValue = (province: string): number | null => {
    const work = (flows?.workplaces ?? []).find((row: Row) => normalize(row.province) === normalize(province));
    const access = accessRows.find((row) => normalize(row.name) === normalize(province));
    const raw = atlasMetric === 'industrial-jobs' ? work?.industrialJobs
      : atlasMetric === 'health' ? access?.health_primary_pop_share_within_30min
      : access?.school_any_pop_share_within_30min;
    if (raw == null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const metricRows = (flows?.originByProvince ?? []).map((row: Row) => ({ province: row.province, value: metricValue(row.province) }));
  const sortedMetricValues = metricRows.map((row) => row.value).filter((value): value is number => value !== null).sort((a, b) => a - b);
  const mapStyles = Object.fromEntries(PROVINCES.map((province) => {
    const value = metricValue(province.name);
    const rank = value === null ? -1 : sortedMetricValues.filter((candidate) => candidate <= value).length - 1;
    const palette = ['#155E75', '#0F766E', '#B7791F', '#C2410C', '#B91C1C'];
    const bin = rank < 0 ? -1 : Math.min(palette.length - 1, Math.floor((rank / Math.max(sortedMetricValues.length, 1)) * palette.length));
    return [province.id, { fillColor: bin < 0 ? '#64748B' : palette[bin], fillOpacity: bin < 0 ? 0.18 : 0.5, strokeColor: normalize(province.name) === normalize(selectedProvince) ? '#F8FAFC' : '#CBD5E1', weight: normalize(province.name) === normalize(selectedProvince) ? 2.5 : 1, label: value === null ? 'n.d.' : atlasMetric === 'industrial-jobs' ? formatIntegerFr(value) : `${formatNumberFr(value, 0)} %` } satisfies RealMapProvinceStyle];
  })) as Partial<Record<ProvinceId, RealMapProvinceStyle>>;
  const atlasMetricLabel = atlasMetric === 'industrial-jobs' ? 'Emplois industriels CEE' : atlasMetric === 'health' ? 'Population à 30 min des soins primaires' : 'Population à 30 min d’une école';

  if (economyLoading) return <main className="min-h-screen bg-[#0A1016] p-10 text-[#AAB6C4]">Chargement des données économiques…</main>;
  if (!economy || !flows) return <main className="min-h-screen bg-[#0A1016] p-10 text-rose-300">Données économie indisponibles : {economyError}</main>;

  return (
    <main className="min-h-screen bg-[#0A1016] text-[#F2F0EA]">
      <div className="mx-auto max-w-[1500px] space-y-5 px-4 py-6 sm:px-6 xl:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div><p className="text-[10px] uppercase tracking-[.2em] text-[#5EEAD4]">TerraPulse AI · intelligence territoriale</p><h1 className="mt-1 font-serif text-3xl sm:text-4xl">Croisement avec l’économie</h1><p className="mt-2 max-w-4xl text-sm text-[#AAB6C4]">Analyse des liens entre activité, eau, agriculture, capital humain et accès aux services. Les faits observés, proxys, calculs et scénarios restent explicitement séparés.</p></div>
          <div className="rounded-lg border border-white/10 bg-[#0D151D] px-3 py-2 text-xs text-[#AAB6C4]">Sources transversales disponibles : <b className="text-[#5EEAD4]">{statusCount}/6</b>{apiLoading && ' · chargement en cours'}</div>
        </header>

        <nav role="tablist" aria-label="Vues du croisement économique" className="flex gap-2 overflow-x-auto rounded-xl border border-white/10 bg-[#091018] p-1.5">
          {views.map((view) => <button key={view.id} role="tab" aria-selected={activeView === view.id} onClick={() => setActiveView(view.id)} className={`shrink-0 rounded-lg px-3 py-2 text-xs font-medium transition ${activeView === view.id ? 'bg-[#0F5C5E] text-white' : 'text-[#AAB6C4] hover:bg-white/5 hover:text-white'}`}>{view.label}</button>)}
        </nav>

        {api.errors.length > 0 && <div role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100">Certaines sources backend ne répondent pas encore ({api.errors.join(' · ')}). Les résultats disponibles restent affichés; relance le backend pour les données eau et accessibilité.</div>}

        {activeView === 'diagnostic' && <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric title="Activité territoriale proxy" value={`${formatNumberFr(economy.economicEngine.current.index, 1)} / 100`} note={`${economy.economicEngine.current.month} · ${economy.economicEngine.current.observedSignalCount}/${economy.economicEngine.sample.featureCount} signaux`} kind="Estimation statistique · pas PIB" />
            <Metric title="Emplois permanents CEE" value={formatIntegerFr(flows.observed.ceePermanentJobs)} note="Établissements recensés · lieu de travail" kind="Observation officielle · stock CEE" />
            <Metric title="Bassin de Loukkos" value={dam?.fill_rate_pct == null ? 'Donnée en attente' : `${formatNumberFr(dam.fill_rate_pct, 1)} %`} note={dam?.last_date ? `Dernier relevé · ${dam.last_date} · OCR à vérifier` : 'Aucune observation actuellement chargée'} kind="Observation candidate · bassin" />
            <Metric title="Anomalie des pluies" value={latestRain?.value == null ? 'Non disponible' : `${formatNumberFr(latestRain.value, 1)} %`} note={latestRain?.period_end ? `CHIRPS · période finissant le ${latestRain.period_end}` : 'Dernière anomalie CHIRPS disponible'} kind="Proxy climatique · régional" />
          </div>
          <article className={panel}>
            <SectionTitle overline="SIGNAUX ÉCONOMIQUES RELIÉS AUX PILIERS" title="Ports, structure industrielle et coût des trajets" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricMini label={`Tanger Med · ${tangerMedCargo?.period ?? 'période non indiquée'} · tonnage manutentionné`} value={tangerMedCargo ? `${formatNumberFr(Number(tangerMedCargo.value), 0)} Mt · ${tangerMedCargo.reportedChangePct == null ? 'variation n.d.' : `+${formatNumberFr(Number(tangerMedCargo.reportedChangePct), 1)} %`}` : 'Non disponible'} />
              <MetricMini label="Part des deux premières provinces dans l’emploi industriel CEE régional" value={economy.industryPortDiagnostics?.regional?.topTwoProvincesIndustrySharePct == null ? 'n.d.' : `${formatNumberFr(economy.industryPortDiagnostics.regional.topTwoProvincesIndustrySharePct, 1)} %`} />
              <MetricMini label={`Indice de coût de mobilité · ${mobilityLatest?.month ?? 'n.d.'} · base janv. 2017 = 100`} value={mobilityLatest ? `${formatNumberFr(Number(mobilityLatest.index), 1)} · ${mobilityLatest.yoyPct == null ? 'variation n.d.' : `${formatNumberFr(Number(mobilityLatest.yoyPct), 1)} % sur un an`}` : 'Non disponible'} />
              <MetricMini label="Prix de détail de référence du diesel" value={flows.observed.dieselRetailSnapshot ? `${formatNumberFr(Number(flows.observed.dieselRetailSnapshot.min), 2)}–${formatNumberFr(Number(flows.observed.dieselRetailSnapshot.max), 2)} DH/L · ${flows.observed.dieselRetailSnapshot.date}` : 'Non disponible'} />
            </div>
            <p className="mt-3 text-[9px] text-[#8290A0]">Tanger Med est un indicateur d’activité portuaire observé; l’indice mobilité est une estimation à partir du carburant et des trajets modélisés. La concentration CEE décrit le champ recensé, sans mesurer la production.</p>
          </article>
          <div className="grid gap-4 xl:grid-cols-[1.2fr_.8fr]">
            <article className={panel}>
              <SectionTitle overline="LECTURE TERRITORIALE" title="Les trois dimensions mesurables aujourd’hui" />
              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <Insight title="Production et emploi" metric={`${formatIntegerFr(flows.observed.ceeIndustrialJobs)} emplois industriels`} body="Le CEE localise des emplois formels par province. Le HCP RGPH décrit les actifs à leur résidence : leurs univers ne sont pas directement soustractibles." tag="CEE · observé" />
                <Insight title="Ressource en eau" metric={dam?.fill_rate_pct == null ? 'Stock à charger' : `${formatNumberFr(dam.fill_rate_pct, 1)} % de remplissage`} body="La disponibilité de barrage est observée à l’échelle du bassin de Loukkos; elle ne permet pas d’attribuer l’eau disponible à chaque entreprise." tag="Bassin · source candidate" />
                <Insight title="Accès aux services" metric={selectedAccess ? `${formatNumberFr(selectedAccess.hospital_pop_share_within_30min, 0)} % à 30 min des hôpitaux` : 'Comparaison provinciale à charger'} body="Le calcul réseau estime l’accès de la population aux soins et aux écoles. Il ne mesure ni la capacité utilisée ni l’accès propre aux salariés." tag="WorldPop · réseau · estimation" />
              </div>
              <p className="mt-4 text-[10px] leading-relaxed text-[#8290A0]">À cette étape, la plateforme peut quantifier des proximités et des expositions. Elle ne dispose pas de consommations d’eau industrielles par établissement, de dépenses de santé des ménages ou de données individuelles formation–emploi pour établir ces chaînes causales.</p>
            </article>
            <article className={panel}>
              <SectionTitle overline="SYNTHÈSE DU MODÈLE" title="Chaînes d’interdépendance suivies" />
              <div className="mt-4 space-y-2">{[
                ['Pluie / barrage', 'Agriculture et ressources · observation, fréquence mensuelle/quotidienne selon source'],
                ['Industrie / emplois', 'CEE et pôle portuaire · activité formelle localisée'],
                ['Domicile–travail', 'RGPH × CEE · allocation gravitaire, exposition spatiale estimée'],
                ['Santé / école', 'Accès routier et WorldPop · part de population desservie'],
                ['Prix / mobilité', 'IPC HCP et hypothèses carburant · sensibilité conditionnelle'],
              ].map(([a, b]) => <div key={a} className="grid grid-cols-[105px_1fr] gap-2 rounded-lg bg-[#091018] p-2.5 text-[11px]"><b className="text-[#5EEAD4]">{a}</b><span className={quiet}>{b}</span></div>)}</div>
            </article>
          </div>
        </section>}

        {activeView === 'atlas' && <section className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[1.45fr_.55fr]">
            <article className={panel}>
              <div className="flex flex-wrap items-start justify-between gap-3"><div><SectionTitle overline="ATLAS COMPARATIF · PROVINCES" title="Emploi formel et accès aux services" /><p className="mt-1 text-[10px] text-[#8290A0]">Sélectionne une province sur la carte ou dans le tableau. Les données d’accès décrivent la population provinciale, pas les seuls salariés.</p></div><button onClick={onOpenMap} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#5EEAD4] hover:bg-white/5">Ouvrir la carte des flux →</button></div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <label htmlFor="cross-atlas-metric" className="text-[10px] text-[#8290A0]">Couche à comparer</label>
                <select id="cross-atlas-metric" value={atlasMetric} onChange={(event) => setAtlasMetric(event.target.value as AtlasMetric)} className="rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-xs text-white">
                  <option value="industrial-jobs">Emplois industriels CEE</option>
                  <option value="health">Accès aux soins primaires</option>
                  <option value="school">Accès aux écoles</option>
                </select>
                {(['dark', 'satellite'] as RealBasemapStyle[]).map((style) => <button key={style} onClick={() => setBasemapStyle(style)} className={`rounded-lg border px-3 py-2 text-[10px] ${basemapStyle === style ? 'border-[#5EEAD4]/60 bg-[#0F5C5E]/30 text-[#5EEAD4]' : 'border-white/10 text-[#AAB6C4]'}`}>{style === 'dark' ? 'Fond sombre' : 'Satellite'}</button>)}
                <span className="ml-auto text-[10px] text-[#AAB6C4]">{atlasMetricLabel} · classes relatives aux provinces visibles</span>
              </div>
              <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
                <RealLeafletMap
                  zoomedProvince={null}
                  onSelectProvince={(provinceId) => {
                    const province = PROVINCES.find((item) => item.id === provinceId);
                    if (province) setSelectedProvince(province.name);
                  }}
                  basemapStyle={basemapStyle}
                  onChangeBasemapStyle={setBasemapStyle}
                  provinceStyles={mapStyles}
                  showProvinceLabels
                  heightClass="h-[330px] sm:h-[390px]"
                  ariaLabel="Carte comparative des indicateurs économiques et d’accès aux services par province"
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[9px] text-[#8290A0]"><span>Bas</span>{['#155E75', '#0F766E', '#B7791F', '#C2410C', '#B91C1C'].map((color) => <span key={color} className="h-2.5 w-5 rounded-sm" style={{ backgroundColor: color }} />)}<span>Élevé</span><span className="ml-auto">Gris = valeur absente · classes relatives aux provinces présentes</span></div>
              <p className="mt-1 text-[9px] text-[#8290A0]">Les limites administratives sont servies par l’API géographique; la légende classe uniquement les valeurs observées pour l’indicateur choisi.</p>
              <div className="mt-4 overflow-x-auto"><table className="min-w-[800px] w-full text-left text-xs"><thead className="border-b border-white/10 text-[10px] text-[#8290A0]"><tr><th className="p-2">Province</th><th className="p-2 text-right">Actifs résidents RGPH</th><th className="p-2 text-right">Emplois industriels CEE</th><th className="p-2 text-right">Rétention du flux estimé</th><th className="p-2 text-right">Population à 30 min soins primaires</th><th className="p-2 text-right">Population à 30 min école</th></tr></thead><tbody>{(flows.originByProvince as Row[]).map((origin) => {
                const place = accessRows.find((row) => normalize(row.name) === normalize(origin.province));
                const work = destinations.find((row) => normalize(row.province) === normalize(origin.province));
                const cells = (flows.gravityMatrix as Row[]).filter((row) => normalize(row.originProvince) === normalize(origin.province));
                const total = cells.reduce((sum: number, row: Row) => sum + row.workers, 0);
                const local = cells.filter((row: Row) => normalize(row.destinationProvince) === normalize(origin.province)).reduce((sum: number, row: Row) => sum + row.workers, 0);
                return <tr key={origin.province} className={`cursor-pointer border-b border-white/5 hover:bg-white/[.03] ${selectedProvince === origin.province ? 'bg-[#0F5C5E]/10' : ''}`} onClick={() => setSelectedProvince(origin.province)}><th className="p-2 font-medium text-[#E2E8F0]">{origin.province}</th><td className="p-2 text-right tabular-nums">{formatIntegerFr(origin.employedResidents)}</td><td className="p-2 text-right tabular-nums">{formatIntegerFr(work?.industrialJobs ?? 0)}</td><td className="p-2 text-right font-mono text-[#5EEAD4]">{total ? `${formatNumberFr(100 * local / total, 1)} %` : 'n.d.'}</td><td className="p-2 text-right tabular-nums">{place?.health_primary_pop_share_within_30min == null ? 'n.d.' : `${formatNumberFr(place.health_primary_pop_share_within_30min, 1)} %`}</td><td className="p-2 text-right tabular-nums">{place?.school_any_pop_share_within_30min == null ? 'n.d.' : `${formatNumberFr(place.school_any_pop_share_within_30min, 1)} %`}</td></tr>;
              })}</tbody></table></div>
              <p className="mt-3 text-[10px] text-[#8290A0]">La « rétention » est la diagonale de la matrice gravitaire divisée par le flux modélisé de la province; ce n’est pas un taux officiel de navetteurs. L’accès scolaire/sanitaire est une estimation routière WorldPop, pas une mesure de qualité de service.</p>
            </article>
            <article className={panel}><SectionTitle overline="PROFIL SÉLECTIONNÉ" title={selectedProvince} /><div className="mt-4 space-y-3"><MetricMini label="Emplois permanents CEE" value={formatIntegerFr(selectedWorkplace?.permanentJobs ?? 0)} /><MetricMini label="Emplois industriels CEE" value={formatIntegerFr(selectedWorkplace?.industrialJobs ?? 0)} /><MetricMini label="Location Quotient industriel · spécialisation relative" value={selectedIndustry?.industryLq == null ? 'n.d.' : formatNumberFr(Number(selectedIndustry.industryLq), 3)} /><MetricMini label="Concentration sectorielle · HHI du mix CEE" value={selectedIndustry?.sectorMixHhi == null ? 'n.d.' : formatNumberFr(Number(selectedIndustry.sectorMixHhi), 3)} /><MetricMini label="Médecins pour 10 000 habitants · 2SFCA" value={selectedAccess?.doctors_2sfca_per_10k == null ? 'n.d.' : formatNumberFr(selectedAccess.doctors_2sfca_per_10k, 2)} /><MetricMini label="Écoles primaires pour 10 000 · 2SFCA" value={selectedAccess?.primary_schools_2sfca_per_10k == null ? 'n.d.' : formatNumberFr(selectedAccess.primary_schools_2sfca_per_10k, 2)} /></div><p className="mt-3 text-[9px] text-[#8290A0]">LQ = part industrielle provinciale / part industrielle régionale; HHI résume la concentration du mix sectoriel. Le 2SFCA estime la disponibilité relative des services par rapport à la population, pas l’accès propre des salariés.</p></article>
          </div>
        </section>}

        {activeView === 'statistics' && <section className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <article className={panel}><SectionTitle overline="ASSOCIATION EXPLORATOIRE · PAS CAUSALE" title="Pluie CHIRPS et facteur d’activité latent" /><p className="mt-2 text-xs text-[#AAB6C4]">Corrélation de Pearson entre anomalie pluviométrique régionale au mois <i>t</i> et indice d’activité économique proxy au mois <i>t + k</i>. Le facteur est principalement renseigné par PortWatch et Black Marble; la corrélation ne démontre pas une transmission causale.</p><div className="mt-4 overflow-x-auto"><table className="w-full text-sm"><thead className="text-[10px] text-[#8290A0]"><tr><th className="py-2 text-left">Décalage</th><th className="text-right">Mois appariés</th><th className="text-right">r de Pearson</th><th className="text-right">Lecture</th></tr></thead><tbody>{laggedRainStats.map((stat) => <tr key={stat.lag} className="border-t border-white/5"><th className="py-2 text-left font-medium">Pluie → activité +{stat.lag} mois</th><td className="text-right tabular-nums">{stat.n}</td><td className="text-right font-mono">{stat.r == null ? 'n.d.' : formatNumberFr(stat.r, 3)}</td><td className="text-right text-[10px] text-[#AAB6C4]">{stat.r == null ? 'échantillon insuffisant' : Math.abs(stat.r) < .25 ? 'association linéaire faible' : 'association descriptive à contrôler'}</td></tr>)}</tbody></table></div><p className="mt-3 text-[10px] text-[#8290A0]">L’analyse n’ajuste pas la saisonnalité, les tendances, les chocs communs ni la dépendance temporelle; aucun intervalle de confiance ni test causal n’est revendiqué. Références : CHIRPS · HMM/DFM proxy.</p></article>
          <article className={panel}><SectionTitle overline="DONNÉES COMPLÉMENTAIRES" title="Agriculture et prix alimentaires" /><div className="mt-4 grid gap-3 sm:grid-cols-2"><MetricMini label="Observations FAO mensuelles" value={formatIntegerFr(economy.economyAcquiredSignals.faoFoodPriceMonthly.length)} /><MetricMini label="Séries mensuelles du proxy d’activité" value={formatIntegerFr(economy.economicEngine.history.length)} /><MetricMini label="Agrégats de production formelle" value={formatIntegerFr(economy.economyAcquiredSignals.nationalMacro.length)} /><MetricMini label="Campagne agricole disponible" value={api.waterIndicators?.status ? 'Catalogue eau-agriculture chargé' : 'À charger via API'} /></div><p className="mt-3 text-[10px] text-[#8290A0]">L’indice FAO est mondial et les données industrielles/CEE sont de fréquences et géographies différentes. Le prototype ne leur applique pas un coefficient commun ni une régression VAR à faible historique.</p></article>
        </section>}

        {activeView === 'outlook' && <section className="space-y-4">
          <ForecastDecisionLab data={economy} />
          <div className="grid gap-4 lg:grid-cols-2">
            <article className={panel}><SectionTitle overline="ÉCONOMIE · PROXY MULTISIGNAL" title={`Maintenant : ${economy.economicEngine.current.month}`} /><div className="mt-4 flex items-end gap-3"><span className="font-mono text-4xl text-[#5EEAD4]">{formatNumberFr(economy.economicEngine.current.index, 1)}</span><span className="pb-1 text-xs text-[#8290A0]">base historique 100 · non PIB</span></div><div className="mt-4 grid grid-cols-3 gap-2">{economy.economicEngine.forecast.map((point: Row) => <div key={point.month} className="rounded-lg bg-[#091018] p-3"><p className="text-[10px] text-[#8290A0]">{point.month}</p><p className="mt-1 font-mono text-lg">{formatNumberFr(point.index, 1)}</p><p className="text-[9px] text-[#AAB6C4]">80 % · {formatNumberFr(point.lo80, 1)}–{formatNumberFr(point.hi80, 1)}</p></div>)}</div><p className="mt-3 text-[10px] text-[#8290A0]">Backtest d’émissions : MAE {formatNumberFr(economy.economicEngine.backtest.raggedEdgeEmissions.dynamicFactor.maeStandardized, 2)} contre {formatNumberFr(economy.economicEngine.backtest.raggedEdgeEmissions.lastObservation.maeStandardized, 2)} pour le repère dernière observation. Le repère reste meilleur; le facteur n’est pas utilisé comme alerte validée.</p></article>
            <article className={panel}><SectionTitle overline="EAU · SCÉNARIOS 2030" title="Besoins d’eau potable projetés" /><p className="mt-1 text-[10px] text-[#8290A0]">Scénarios publiés par la release water-needs; simulation de demande d’eau potable, pas disponibilité de l’eau industrielle.</p><div className="mt-4 grid gap-3 sm:grid-cols-2">{[waterTrend, waterHigh].filter(Boolean).map((row: Row) => <div key={row.scenario} className="rounded-xl bg-[#091018] p-3"><p className="text-xs text-[#AAB6C4]">{row.scenario === 'trend' ? 'Tendance' : 'Hausse d’usage'} · {row.year}</p><p className="mt-1 font-mono text-xl text-sky-300">{formatNumberFr(row.delivered_need_m3 / 1e6, 1)} Mm³/an</p><p className="text-[10px] text-[#AAB6C4]">{formatNumberFr(row.population / 1e6, 2)} M personnes · +{formatNumberFr(row.extra_delivered_pct, 1)} % vs base</p></div>)}</div>{!waterTrend && <p className="mt-4 text-sm text-amber-200">Données de scénario eau indisponibles; relance l’API backend.</p>}<p className="mt-3 text-[10px] text-[#8290A0]">Pas de prévision d’approvisionnement, de stress industriel ni de probabilité de pénurie générée ici. Le stock Loukkos reste une observation distincte.</p></article>
          </div>
          <article className={panel}><SectionTitle overline="TRAJECTOIRE ET INCERTITUDE" title="Facteur d’activité : historique et prévision"/><p className="mt-1 text-[10px] text-[#8290A0]">Émissions multisignaux agrégées dans le proxy économique existant. La bande représente l’intervalle publié par le modèle; elle ne correspond pas à un intervalle de PIB HCP.</p><EconomicFactorChart history={economy.economicEngine.history} forecast={economy.economicEngine.forecast}/></article>
          <article className={panel}><SectionTitle overline="HMM MULTISIGNAL · OBSERVATION HISTORIQUE" title={multivariateCurrent?.label ?? 'Régime conjoint non disponible'} /><p className="mt-2 text-xs text-[#AAB6C4]">Dernier mois commun : {multivariateCurrent?.month ?? multivariateModel?.period?.last ?? 'n.d.'} · {multivariateModel?.period?.completeMonths ?? 'n.d.'} mois complets · port, Black Marble et prix carburant. Ce classement de signaux n’est pas un régime de PIB; l’absence de données conjointes récentes interdit de l’interpréter comme situation présente.</p><div className="mt-4 grid gap-2 sm:grid-cols-3">{(multivariateModel?.states as Row[] | undefined)?.map((state) => { const probability = Number((multivariateCurrent?.nextMonthConditionalRegimeProbabilities as number[] | undefined)?.[state.id]); return <div key={state.id} className="rounded-lg bg-[#091018] p-3"><div className="flex items-baseline justify-between gap-2"><p className="text-xs text-[#AAB6C4]">Vers {state.label}</p><b className="font-mono text-[#5EEAD4]">{Number.isFinite(probability) ? `${formatNumberFr(probability * 100, 1)} %` : 'n.d.'}</b></div><div className="mt-2 h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full rounded bg-[#5EEAD4]" style={{ width: `${Number.isFinite(probability) ? Math.max(0, Math.min(100, probability * 100)) : 0}%` }} /></div><p className="mt-2 text-[9px] text-[#8290A0]">Transition conditionnelle depuis l’état {multivariateState?.label ?? 'courant'} · calculée sur l’historique du modèle</p></div>; })}</div><p className="mt-3 text-[9px] text-[#8290A0]">Source modèle : HMM gaussien à émissions diagonales · probabilités conditionnelles de transition · calibration sur PIB HCP non réalisée.</p></article>
          <article className={panel}><SectionTitle overline="VEILLE" title="État des alertes croisées" /><div className="mt-3 grid gap-3 md:grid-cols-3"><Notice title="Régime économique" text="Le backtest du proxy ne bat pas encore le benchmark naïf : alerte économique désactivée." tone="amber"/><Notice title="Risque hydrique-économique" text="Stock Loukkos disponible au bassin; pas de consommation industrielle sectorielle pour quantifier les emplois exposés." tone="blue"/><Notice title="Agriculture → inflation / revenus" text="Séries agricoles historiques et prix mondiaux disponibles; transmission locale non calibrée." tone="blue"/></div></article>
        </section>}

        {activeView === 'stress-test' && <section className="grid gap-4 xl:grid-cols-[.8fr_1.2fr]">
          <article className={panel}><SectionTitle overline="SCÉNARIO CONDITIONNEL" title="Tester un nouveau pôle industriel" /><p className="mt-2 text-xs text-[#AAB6C4]">Ajoute des emplois formels hypothétiques. L’allocation des origines reconstruit le modèle gravitaire sur toutes les communes.</p><div className="mt-4 space-y-4"><label className="block text-xs text-[#AAB6C4]">Province d’implantation<select value={selectedProvince} onChange={(event) => setSelectedProvince(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-sm text-white">{destinations.map((row) => <option key={row.province}>{row.province}</option>)}</select></label><label className="block text-xs text-[#AAB6C4]">Nouveaux emplois : <b className="text-[#5EEAD4]">{formatIntegerFr(newJobs)}</b><input type="range" min={0} max={20000} step={500} value={newJobs} onChange={(event) => setNewJobs(Number(event.target.value))} className="mt-2 w-full accent-[#2DD4BF]"/><span className="flex justify-between text-[9px]"><span>0</span><span>20 000</span></span></label><label className="block text-xs text-[#AAB6C4]">Hausse hypothétique du diesel : +{dieselShock} %<select value={dieselShock} onChange={(event) => setDieselShock(Number(event.target.value))} className="mt-1 w-full rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-sm text-white"><option value={0}>0 %</option><option value={10}>10 %</option><option value={20}>20 %</option></select></label><label className="block text-xs text-[#AAB6C4]">Occupation des voitures : {formatNumberFr(occupancy, 1)} personne(s)<input type="range" min={1} max={3} step={0.1} value={occupancy} onChange={(event) => setOccupancy(Number(event.target.value))} className="mt-2 w-full accent-[#2DD4BF]"/></label><label className="block text-xs text-[#AAB6C4]">Consommation d’eau industrielle supposée par emploi (L/jour)<input type="number" min={0} value={waterLitresPerWorker} onChange={(event) => setWaterLitresPerWorker(event.target.value)} placeholder="À renseigner pour calculer" className="mt-1 w-full rounded-lg border border-white/10 bg-[#091018] px-3 py-2 text-sm text-white"/><span className="mt-1 block text-[9px] text-[#8290A0]">Aucun coefficient par emploi n’est disponible; pas de valeur par défaut.</span></label></div></article>
          <div className="space-y-4"><article className={panel}><SectionTitle overline="RÉSULTATS DU SCÉNARIO" title="Conséquences simulées"/><div className="mt-3 grid gap-3 sm:grid-cols-3"><MetricMini label="Nouveaux emplois alloués" value={formatIntegerFr(newJobs)} /><MetricMini label="Actifs en voiture estimés" value={formatIntegerFr(simulated?.carWorkers ?? 0)} /><MetricMini label="Distance moyenne géographique" value={`${formatNumberFr(simulated?.meanDistance ?? 0, 1)} km`} /><MetricMini label="Véhicules-km additionnels / jour" value={`≈ ${formatIntegerFr(extraCarKm)}`} /><MetricMini label="Carburant additionnel / jour" value={`≈ ${formatIntegerFr(extraFuelLitres)} L`} /><MetricMini label={`Surcoût diesel +${dieselShock}% / jour`} value={`≈ ${formatIntegerFr(fuelCost)} DH`} /><MetricMini label="Demande d’eau industrielle / jour" value={extraWaterM3 == null ? 'Non calculée' : `≈ ${formatNumberFr(extraWaterM3, 1)} m³`} /><MetricMini label="Besoins santé / compétences" value="Non quantifiés" /></div><p className="mt-3 text-[10px] leading-relaxed text-[#8290A0]">Déplacement : distances géographiques modélisées par commune, aller-retour, part voiture RGPH et hypothèse 7 L/100 km, occupation choisie. Ce n’est ni une prévision de trafic ni une estimation de causalité. Le surcoût applique le prix indicatif Sadiqi national.</p></article><article className={panel}><SectionTitle overline="ORIGINES MODÉLISÉES" title="Résidence potentielle des travailleurs"/><div className="mt-3 space-y-2">{originAllocation.slice(0, 8).map((row: Row) => <div key={row.province} className="grid grid-cols-[1fr_2fr_70px] items-center gap-2 text-xs"><span className="truncate text-[#CBD5E1]">{row.province}</span><span className="h-2 overflow-hidden rounded bg-white/10"><span className="block h-full rounded bg-[#2DD4BF]" style={{ width: `${newJobs > 0 ? row.workers / newJobs * 100 : 0}%` }}/></span><span className="text-right font-mono text-[#5EEAD4]">≈ {formatIntegerFr(row.workers)}</span></div>)}</div><p className="mt-3 text-[9px] text-[#8290A0]">Allocation gravitaire complète estimée; les nouvelles embauches peuvent avoir un profil différent.</p></article></div>
        </section>}

        {activeView === 'stress-test' && <section className={panel}>
          <SectionTitle overline="COMPARAISON CONDITIONNELLE" title="Comparer les huit implantations" />
          <p className="mt-2 text-xs text-[#AAB6C4]">Même nombre d’emplois et même occupation des voitures. Classement par litres de diesel estimés pour les navettes en voiture ; ce n’est pas un classement économique global des provinces.</p>
          <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[650px] text-xs"><thead className="text-[#8290A0]"><tr><th className="py-2 text-left">Lieu de travail</th><th className="text-right">Actifs en voiture</th><th className="text-right">Distance moyenne</th><th className="text-right">Carburant / jour</th><th className="text-right">Surcoût du choc / jour</th></tr></thead><tbody>{locationComparison.map(row => <tr key={row.province} onClick={() => setSelectedProvince(row.province)} className={`cursor-pointer border-t border-white/5 hover:bg-white/5 ${normalize(row.province) === normalize(selectedProvince) ? 'bg-teal-400/10 text-teal-200' : ''}`}><th className="py-2 text-left font-medium">{row.province}</th><td className="text-right">{formatIntegerFr(row.carWorkers)}</td><td className="text-right">{formatNumberFr(row.meanDistance, 1)} km</td><td className="text-right">{formatIntegerFr(row.litres)} L</td><td className="text-right">{formatIntegerFr(row.litres * (Number(diesel?.min ?? 0) + Number(diesel?.max ?? 0)) / 2 * dieselShock / 100)} DH</td></tr>)}</tbody></table></div>
        </section>}

        {activeView === 'policy' && <section className="space-y-4">
          <article className={panel}><SectionTitle overline="ARBITRAGE PUBLIC · INDICATEURS OBSERVÉS ET SCÉNARIOS SÉPARÉS" title="Relier un projet aux capacités du territoire"/><p className="mt-2 max-w-4xl text-xs text-[#AAB6C4]">Pas de score multicritère arbitraire : cette grille met en regard les éléments que la plateforme peut documenter et ceux qui restent à mesurer avant d’autoriser une conclusion de soutenabilité.</p><div className="mt-4 overflow-x-auto"><table className="min-w-[720px] w-full text-left text-xs"><thead className="text-[10px] text-[#8290A0]"><tr><th className="py-2">Dimension / ODD</th><th>Preuve disponible</th><th>Lecture décisionnelle</th><th>Statut</th></tr></thead><tbody>{[
            ['Eau · ODD 6', `Stock du bassin Loukkos${dam?.fill_rate_pct == null ? ' non chargé' : ` · ${formatNumberFr(dam.fill_rate_pct, 1)} % au ${dam.last_date} · OCR à vérifier`}`, 'Contexte de ressource à l’échelle du bassin; pas de quota industriel par site.', 'Observation candidate · contrôle visuel requis'],
            ['Agriculture · ODD 2, 13', `Pluie CHIRPS ${latestRain?.period_end ?? 'indisponible'}`, 'À croiser avec rendement/emploi agricole avant d’estimer pertes ou inflation.', 'Proxy climatique'],
            ['Emploi · ODD 8, 9', `${formatIntegerFr(flows.observed.ceeIndustrialJobs)} emplois industriels CEE TTA`, 'La matrice domicile-travail localise une exposition résidentielle simulée.', 'Observation + modèle'],
            ['Éducation · ODD 4, 10', selectedAccess?.school_any_pop_share_within_30min == null ? 'Accès routier non chargé' : `${formatNumberFr(selectedAccess.school_any_pop_share_within_30min, 1)} % à 30 min dans ${selectedProvince}`, 'Accessibilité aux écoles; pas données de filières/compétences ou débouchés.', 'Estimation réseau'],
            ['Santé · ODD 3, 11', selectedAccess?.hospital_pop_share_within_30min == null ? 'Accès routier non chargé' : `${formatNumberFr(selectedAccess.hospital_pop_share_within_30min, 1)} % à 30 min dans ${selectedProvince}`, 'Accessibilité population; pas pression clinique ni absentéisme salarié.', 'Estimation réseau'],
          ].map(([dimension, proof, reading, state]) => <tr key={dimension} className="border-t border-white/5"><th className="py-3 font-medium text-[#E2E8F0]">{dimension}</th><td className="max-w-[240px] py-3 pr-3 text-[#CBD5E1]">{proof}</td><td className="max-w-[310px] py-3 pr-3 text-[#AAB6C4]">{reading}</td><td className="py-3 text-[10px] text-[#FBBF24]">{state}</td></tr>)}</tbody></table></div></article>
          <article className={panel}><SectionTitle overline="DATA GAP PRIORITAIRE" title="Ce qui rendrait les prochains modèles identifiables"/><div className="mt-3 grid gap-3 md:grid-cols-3"><Need title="Industrie × eau" text="Consommation d’eau par établissement/branche, quotas et source d’approvisionnement liés aux zones industrielles."/><Need title="Agriculture × revenus" text="Rendements/production par commune et campagne, emploi agricole, revenus et prix de détail observés localement."/><Need title="Compétences × emploi" text="Offres ANAPEC/privées avec métier normalisé + formations diplômantes/capacités par bassin d’emploi."/><Need title="Santé × productivité" text="Personnel/capacité par établissement, fréquentation et absentéisme agrégés et protégés."/><Need title="Investissement × impact" text="Projets géolocalisés avec calendrier, montants réalisés, branche, besoins en eau/énergie/emplois."/><Need title="Chocs × validation" text="Séries longues régionales cohérentes pour backtests hors échantillon et identification des transmissions."/></div></article>
        </section>}

        <footer className="border-t border-white/10 pt-3 text-[10px] text-[#8290A0]">Actualisation API : {apiLoading ? 'en cours' : `${statusCount}/6 domaines chargés`} · Tous les croisements sont descriptifs ou conditionnels; les corrélations ne sont pas causales. Eau potable et eau industrielle restent des périmètres distincts.</footer>
      </div>
    </main>
  );
}

function Metric({ title, value, note, kind }: { title: string; value: string; note: string; kind: string }) { return <article className={`${panel} min-h-[142px]`}><p className="text-[10px] text-[#AAB6C4]">{title}</p><p className="mt-2 font-mono text-2xl font-semibold text-[#5EEAD4]">{value}</p><p className="mt-1 text-[10px] text-[#AAB6C4]">{note}</p><p className="mt-3 border-t border-white/5 pt-2 text-[9px] text-[#8290A0]">{kind}</p></article>; }
function MetricMini({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border border-white/5 bg-[#091018] p-3"><p className="text-[9px] leading-snug text-[#8290A0]">{label}</p><p className="mt-1 text-sm font-semibold text-[#E2E8F0]">{value}</p></div>; }
function SectionTitle({ overline, title }: { overline: string; title: string }) { return <><p className="text-[9px] uppercase tracking-[.16em] text-[#5EEAD4]">{overline}</p><h2 className="mt-1 font-serif text-xl">{title}</h2></>; }
function Insight({ title, metric, body, tag }: { title: string; metric: string; body: string; tag: string }) { return <article className="rounded-xl border border-white/5 bg-[#091018] p-3"><p className="text-xs text-[#AAB6C4]">{title}</p><p className="mt-2 text-lg font-semibold text-[#E2E8F0]">{metric}</p><p className="mt-2 text-[10px] leading-relaxed text-[#AAB6C4]">{body}</p><p className="mt-3 text-[9px] uppercase tracking-wide text-[#5EEAD4]">{tag}</p></article>; }
function Notice({ title, text, tone }: { title: string; text: string; tone: 'amber' | 'blue' }) { return <article className={`rounded-xl border p-3 ${tone === 'amber' ? 'border-amber-300/20 bg-amber-300/5' : 'border-sky-300/15 bg-sky-300/[.03]'}`}><h3 className={`text-xs font-semibold ${tone === 'amber' ? 'text-amber-200' : 'text-sky-200'}`}>{title}</h3><p className="mt-2 text-[10px] leading-relaxed text-[#AAB6C4]">{text}</p></article>; }
function Need({ title, text }: { title: string; text: string }) { return <article className="rounded-lg border border-white/5 bg-[#091018] p-3"><h3 className="text-xs font-semibold text-[#FBBF24]">{title}</h3><p className="mt-1 text-[10px] leading-relaxed text-[#AAB6C4]">{text}</p></article>; }

function EconomicFactorChart({ history, forecast }: { history: Row[]; forecast: Row[] }) {
  const points = history.slice(-30).filter((row) => Number.isFinite(Number(row.index)));
  const future = forecast.filter((row) => Number.isFinite(Number(row.index)));
  if (!points.length || !future.length) return <p className="mt-4 text-xs text-[#AAB6C4]">Série historique ou prévision indisponible.</p>;

  const width = 900;
  const height = 250;
  const margin = { top: 18, right: 18, bottom: 34, left: 48 };
  const boundedForecast = future.filter((row) => row.lo80 != null && row.hi80 != null && Number.isFinite(Number(row.lo80)) && Number.isFinite(Number(row.hi80)));
  const allValues = [...points.map((row) => Number(row.index)), ...future.map((row) => Number(row.index)), ...boundedForecast.flatMap((row) => [Number(row.lo80), Number(row.hi80)])].filter(Number.isFinite);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(rawMax - rawMin, 1);
  const minY = rawMin - span * 0.12;
  const maxY = rawMax + span * 0.12;
  const chartWidth = width - margin.left - margin.right;
  const chartHeight = height - margin.top - margin.bottom;
  const count = points.length + future.length;
  const x = (index: number) => margin.left + (count <= 1 ? 0 : index / (count - 1)) * chartWidth;
  const y = (value: number) => margin.top + ((maxY - value) / (maxY - minY)) * chartHeight;
  const historicalPath = points.map((row, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(Number(row.index)).toFixed(1)}`).join(' ');
  const forecastPoints = [points[points.length - 1], ...future];
  const forecastPath = forecastPoints.map((row, index) => {
    const position = index === 0 ? points.length - 1 : points.length - 1 + index;
    return `${index ? 'L' : 'M'} ${x(position).toFixed(1)} ${y(Number(row.index)).toFixed(1)}`;
  }).join(' ');
  const upper = boundedForecast.map((row) => `${x(points.length + future.indexOf(row)).toFixed(1)},${y(Number(row.hi80)).toFixed(1)}`);
  const lower = [...boundedForecast].reverse().map((row) => {
    const sourceIndex = future.indexOf(row);
    return `${x(points.length + sourceIndex).toFixed(1)},${y(Number(row.lo80)).toFixed(1)}`;
  });
  const band = [...upper, ...lower].join(' ');
  const dividerX = x(points.length - 0.5);
  const lastX = x(count - 1);

  return <div className="mt-3 overflow-x-auto">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Historique et prévision du facteur économique latent avec intervalle à 80 %" className="min-w-[680px] w-full">
      {[0, 0.5, 1].map((fraction) => {
        const value = maxY - fraction * (maxY - minY);
        const yy = y(value);
        return <g key={fraction}><line x1={margin.left} x2={width - margin.right} y1={yy} y2={yy} stroke="#263442" strokeDasharray="3 5"/><text x={margin.left - 8} y={yy + 4} textAnchor="end" fill="#8290A0" fontSize="11">{formatNumberFr(value, 0)}</text></g>;
      })}
      <polygon points={band} fill="#FBBF24" fillOpacity="0.12" />
      <line x1={dividerX} x2={dividerX} y1={margin.top} y2={height - margin.bottom} stroke="#FBBF24" strokeDasharray="4 5" />
      <path d={historicalPath} fill="none" stroke="#5EEAD4" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <path d={forecastPath} fill="none" stroke="#FBBF24" strokeWidth="2.5" strokeDasharray="6 4" strokeLinejoin="round" strokeLinecap="round" />
      <text x={margin.left} y={height - 10} fill="#8290A0" fontSize="11">{points[0].month}</text>
      <text x={dividerX - 6} y={margin.top + 12} textAnchor="end" fill="#FBBF24" fontSize="11">Prévision →</text>
      <text x={lastX} y={height - 10} textAnchor="end" fill="#8290A0" fontSize="11">{future[future.length - 1].month}</text>
      <text x={width - margin.right} y={margin.top + 12} textAnchor="end" fill="#AAB6C4" fontSize="11">Base 100 · proxy statistique</text>
    </svg>
  </div>;
}
