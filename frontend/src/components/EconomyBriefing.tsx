import { useMemo, useState } from 'react';
import { ForecastDecisionLab } from './ForecastDecisionLab';
import type { ReactNode } from 'react';
import { Activity, Anchor, BriefcaseBusiness, Building2, Fuel, Ship, Sparkles, TrainFront, TriangleAlert, TrendingDown, TrendingUp } from 'lucide-react';
import { EconomySignals } from './EconomySignals';
import { FuelPriceSection } from './FuelPriceSection';
import { IndustryPortObservatory } from './IndustryPortObservatory';
import { TerritorialEconomyView } from './TerritorialEconomyView';
import { RealBasemapStyle, RealLeafletMap, RealMapLine, RealMapMarker } from './RealLeafletMap';
import { useEconomyPageData, type EconomyPageData } from '../data/EconomyPageDataContext';
import { PROVINCES, type ProvinceId } from '../data/ttaData';
import { formatIntegerFr, formatMonthFr, formatNumberFr, formatPercentFr } from '../utils/formatters';
import { computeCreditDepositRatio, computeLandConsumptionRatio, computeWaterReserveDays } from '../data/costOfLivingData';

type MapLayer = 'industry-port' | 'employee-flows' | 'stations' | 'ais';
type Props = {
  onOpenMap?: (layer: MapLayer) => void;
  onOpenCostOfLiving?: () => void;
  onOpenOverview?: () => void;
};

const darkCard = 'rounded-2xl border border-white/10 bg-[#0D151D]';
const lightCard = 'rounded-xl border border-[#E2DDD2] bg-white';
const monthLabel = (value: string) => formatMonthFr(value);
const modelLabel: Record<string, string> = {
  naive: 'Dernier mois observé', seasonal: 'Même mois de l’année précédente', ridge: 'Ridge avec retards',
};

export function EconomyBriefing(props: Props) {
  const { data, loading, error } = useEconomyPageData();
  if (loading) return <main className="min-h-screen bg-[#0A1016] p-10 text-[#AAB6C4]">Chargement des données économiques…</main>;
  if (!data) return <main className="min-h-screen bg-[#0A1016] p-10 text-rose-300">Données économiques indisponibles : {error}</main>;
  return <EconomyBriefingContent {...props} pageData={data} />;
}

function EconomyBriefingContent({ onOpenMap, onOpenCostOfLiving, onOpenOverview, pageData }: Props & { pageData: EconomyPageData }) {
  const snapshot = pageData.ipcDemoSnapshot;
  const costData = pageData.costOfLivingData;
  const forecastData = pageData.economyForecasts;
  const results = pageData.economyResults;
  const employeeFlows = pageData.employeeFlows;
  const industry = pageData.industryPortDiagnostics;
  const acquired = pageData.economyAcquiredSignals;
  const factor = pageData.economicEngine;
  const nightRegimes = pageData.nightlightsRegimes;
  const portRegimes = pageData.economicRegimes;
  const multiRegimes = pageData.economicRegimesMultivariate;
  const cities = snapshot.cities;
  const [selectedCity, setSelectedCity] = useState('');
  const [mapLayer, setMapLayer] = useState<MapLayer>('industry-port');
  const [basemap, setBasemap] = useState<RealBasemapStyle>('dark');
  const [province, setProvince] = useState('Tanger-Assilah');
  const [shockPct, setShockPct] = useState(-10);
  const [shockDestination, setShockDestination] = useState('Toute la région');
  const cityRows = cities.filter((city) => !selectedCity || city.name === selectedCity);
  const modeRows = Object.entries(employeeFlows.observed.modeSharesPct).sort((a, b) => b[1] - a[1]);
  const surveyQ4 = acquired.businessSurvey.filter((r) => r.reference_period === '2026-Q4' && r.indicator === 'production');
  const faoLatest = ['FAO Food Price Index', 'Cereals', 'Oils', 'Meat', 'Dairy', 'Sugar'].map((indicator) => acquired.faoFoodPriceMonthly.filter((row) => row.indicator === indicator).at(-1)).filter((row) => row !== undefined);
  const relevantIppi = acquired.ippiOctober.filter((r) => /automobile|textile|habillement|chimique|mat[eé]riels de transport|manufacturi[eè]res hors|[eé]quipements [eé]lectriques|industries alimentaires/i.test(r.branch));
  const tangerMedYtd = acquired.tangerMedQ3.find((r) => r.indicator === 'cargo_throughput' && r.period === '2026-01/09');
  const tangerMedQuarter = acquired.tangerMedQ3.find((r) => r.indicator === 'cargo_throughput' && r.period === '2026-Q3');
  const regionalIndustry = industry.regional;

  const shockExposure = useMemo(() => {
    const industrialShares = new Map(industry.provinces.map((row) => [row.province, row.permanentJobs ? row.industrialJobs / row.permanentJobs : 0]));
    const impacts = new Map<string, number>();
    employeeFlows.gravityMatrix.filter((cell) => shockDestination === 'Toute la région' || normalize(cell.destinationProvince) === normalize(shockDestination)).forEach((cell) => {
      impacts.set(cell.originProvince, (impacts.get(cell.originProvince) ?? 0) + cell.workers * (industrialShares.get(cell.destinationProvince) ?? 0) * shockPct / 100);
    });
    return [...impacts.entries()].map(([province, jobs]) => ({ province, jobs })).sort((a, b) => Math.abs(b.jobs) - Math.abs(a.jobs));
  }, [shockPct, shockDestination]);

  const provinceStyles = useMemo(() => {
    const styles: Partial<Record<ProvinceId, { fillColor: string; fillOpacity: number; strokeColor: string; weight: number; label: string }>> = {};
    industry.provinces.forEach((row) => {
      const meta = PROVINCES.find((p) => normalize(p.name) === normalize(row.province));
      if (!meta) return;
      const share = row.regionalIndustrialJobsSharePct;
      const exposure = shockExposure.find((item) => normalize(item.province) === normalize(row.province));
      const shockMode = mapLayer === 'employee-flows';
      styles[meta.id] = {
        fillColor: shockMode ? (exposure && Math.abs(exposure.jobs) > 1 ? '#FB7185' : '#263746') : share >= 40 ? '#F59E0B' : share >= 10 ? '#0F766E' : '#334155',
        fillOpacity: shockMode ? (exposure && Math.abs(exposure.jobs) > 1 ? 0.35 + Math.min(0.5, Math.abs(exposure.jobs) / 5000) : 0.22) : 0.48 + Math.min(0.35, share / 160),
        strokeColor: '#A7F3D0', weight: 1, label: `${row.province} · ${formatIntegerFr(row.industrialJobs)} emplois industriels CEE`,
      };
    });
    return styles;
  }, [mapLayer, shockExposure]);

  const lines: RealMapLine[] = mapLayer === 'employee-flows'
    ? employeeFlows.gravityFlows.slice(0, 42).map((flow, i) => ({
      id: `flow-${i}`, points: [], latLngs: [flow.from as [number, number], flow.to as [number, number]],
      color: flow.workers >= 10000 ? '#FBBF24' : flow.workers >= 2500 ? '#2DD4BF' : '#38BDF8',
      weight: Math.max(1, Math.min(4, Math.sqrt(flow.workers) / 45)), opacity: 0.48,
      tooltip: `${flow.origin} → ${flow.destination} · ≈ ${formatIntegerFr(flow.workers)} actifs alloués · ${formatNumberFr(flow.distanceKm, 1)} km en ligne droite · modèle gravitaire`,
    })) : [];

  const markers: RealMapMarker[] = mapLayer === 'industry-port'
    ? [
      ...results.industryPort.sites.map((site) => ({
        id: `site-${site.id}`, latLng: [site.lat, site.lon] as [number, number],
        color: site.type === 'port' ? '#38BDF8' : '#FBBF24', shape: site.type === 'port' ? 'square' as const : 'diamond' as const,
        radiusPx: site.type === 'port' ? 8 : 6, label: site.name, showLabel: false,
        tooltip: `${site.name} · ${site.stat} · ${site.substat} · repère géographique indicatif`,
      })),
      ...employeeFlows.workplaces.map((w) => ({
        id: `work-${w.province}`, latLng: [w.lat, w.lon] as [number, number], color: '#FDE68A', shape: 'circle' as const,
        radiusPx: Math.max(5, Math.min(12, Math.sqrt(w.industrialJobs) / 38)),
        tooltip: `${w.province} · ${formatIntegerFr(w.permanentJobs)} emplois CEE dont ${formatIntegerFr(w.industrialJobs)} industriels`,
      })),
    ]
    : mapLayer === 'stations'
      ? employeeFlows.fuelStations.map((s, i) => ({ id: `fuel-${i}`, latLng: [s.lat, s.lon] as [number, number], color: '#CBD5E1', strokeColor: '#0F172A', shape: 'ring' as const, radiusPx: 3, opacity: 0.65, tooltip: `${s.name} · point OpenStreetMap; fréquentation et ventes inconnues` }))
      : [
        ...employeeFlows.communes.map((c) => ({ id: `origin-${c.code}`, latLng: [c.lat, c.lon] as [number, number], color: '#5EEAD4', radiusPx: Math.max(2, Math.min(8, Math.sqrt(c.employedResidents) / 115)), opacity: 0.62, tooltip: `${c.name} · ${formatIntegerFr(c.employedResidents)} actifs occupés résidents (RGPH)` })),
        ...employeeFlows.workplaces.map((w) => ({ id: `dest-${w.province}`, latLng: [w.lat, w.lon] as [number, number], color: '#FBBF24', shape: 'diamond' as const, radiusPx: Math.max(6, Math.min(13, Math.sqrt(w.permanentJobs) / 36)), tooltip: `${w.province} · ${formatIntegerFr(w.permanentJobs)} emplois permanents CEE` })),
      ];

  const industrialShareTopTwo = regionalIndustry.topTwoProvincesIndustrySharePct;
  const commuteLiters = employeeFlows.observed.modeledCarLitresDay;

  return (
    <main className="min-h-screen bg-[#0A1016] text-[#F2F0EA]">
      <div className="w-full px-4 py-6 sm:px-6 lg:px-8 xl:px-10 space-y-6">
        <header className="flex flex-col gap-5 border-b border-white/10 pb-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="flex items-center gap-2 text-xs uppercase tracking-[.2em] text-[#5EEAD4]"><Activity size={15} /> Observatoire économique territorial · HCP / TerraPulse</p>
            <h1 className="mt-2 font-serif text-3xl sm:text-4xl">Économie de Tanger–Tétouan–Al Hoceïma</h1>
            <p className="mt-2 max-w-3xl text-sm text-[#AAB6C4]">Repères officiels, signaux rapides, prévisions expérimentales et scénarios — chacun avec son périmètre et son niveau de preuve.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="#indicateurs" className="rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5">Indicateurs</a><a href="#territoire" className="rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5">Carte territoriale</a><a href="#secteurs" className="rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5">Industrie & ports</a><a href="#mobilite" className="rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5">Emploi & mobilité</a><a href="#prix-chocs" className="rounded-full border border-white/10 px-3 py-2 text-xs text-[#C5CFD9] hover:bg-white/5">Prix & chocs</a>
          </div>
        </header>

        <div className="flex flex-wrap gap-2 text-[11px]" aria-label="Statut des informations">
          <Badge tone="green">Observation officielle</Badge><Badge tone="blue">Calcul dérivé</Badge><Badge tone="amber">Estimation statistique</Badge><Badge tone="violet">Prévision / simulation</Badge>
        </div>

        <ForecastDecisionLab data={pageData} />
        <section id="modeles" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="Moteur statistique · résultats calculés" title="Pulse économique latent et régimes observés" description="Sorties des modèles ajustés sur les données disponibles; chaque indicateur conserve sa date de dernière observation." />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <ModelResult title="Facteur d’activité dynamique" value={`${formatNumberFr(factor.current.index, 1)} / 100`} period={factor.current.month} detail={`Prévision ${factor.forecast.at(-1)!.month} : ${formatNumberFr(factor.forecast.at(-1)!.index, 1)} · intervalle à 80 % : ${formatNumberFr(factor.forecast.at(-1)!.lo80, 1)}–${formatNumberFr(factor.forecast.at(-1)!.hi80, 1)}`} meta={`${factor.sample.months} mois · ${factor.current.observedSignalCount}/${factor.sample.featureCount} émissions au dernier mois · Kalman ragged-edge`} />
            <ModelResult title="Régime des escales portuaires" value={portRegimes.current.label} period={portRegimes.current.month} detail={`${formatNumberFr(portRegimes.current.probabilities[portRegimes.current.state] * 100, 1)} % de probabilité · variation observée ${formatNumberFr(portRegimes.current.observedYoYGrowthPct, 1)} %`} meta="HMM à 3 états · PortWatch · série mensuelle jusqu’en octobre 2026" tone="amber" />
            <ModelResult title="Régime multivarié conjoint" value={multiRegimes.current.label} period={multiRegimes.current.month} detail={`État le plus probable au mois suivant : ${formatNumberFr(Math.max(...multiRegimes.current.nextMonthConditionalRegimeProbabilities) * 100, 1)} %`} meta={`${multiRegimes.period.completeMonths} mois · ports, luminosité, prix du carburant`} />
            <ModelResult title="Régime de luminosité nocturne" value={nightRegimes.states[nightRegimes.current.state].label} period={nightRegimes.current.month} detail={`Radiance annuelle observée : ${formatNumberFr(nightRegimes.current.observedRadianceGrowthPct, 1)} % · probabilité du régime ${formatNumberFr(nightRegimes.current.probabilities[nightRegimes.current.state] * 100, 1)} %`} meta={`VIIRS mensuel QA0 · HMM à  ${nightRegimes.selection.selectedStates} états`} tone="blue" />
          </div>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,.8fr)]">
            <article className={`${darkCard} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-medium">Trajectoire du facteur latent · base historique 100</h3><p className="mt-1 text-xs text-[#8290A0]">Filtre de Kalman ragged-edge : chaque mois utilise uniquement les émissions déjà disponibles.</p></div><span className="rounded-full bg-white/5 px-2 py-1 text-[10px] text-[#AAB6C4]">{factor.current.observedSignalCount}/{factor.sample.featureCount} signaux · {factor.current.month}</span></div>
              <FactorChart history={factor.history} forecast={factor.forecast} />
              <div className="mt-3 flex flex-wrap gap-2">{factor.sample.coverage.map((signal) => <span key={signal.key} className="rounded-full border border-white/10 bg-white/[.03] px-2 py-1 text-[10px] text-[#AAB6C4]">{signal.label} · {signal.lastMonth ?? 'indisponible'} · {signal.observations} mois</span>)}</div>
              <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-[#AAB6C4]"><span>Backtest glissant des émissions standardisées · n = {factor.backtest.raggedEdgeEmissions.dynamicFactor.n}</span><span>MAE facteur {formatNumberFr(factor.backtest.raggedEdgeEmissions.dynamicFactor.maeStandardized, 2)} · dernière observation {formatNumberFr(factor.backtest.raggedEdgeEmissions.lastObservation.maeStandardized, 2)}</span><span>RMSE facteur {formatNumberFr(factor.backtest.raggedEdgeEmissions.dynamicFactor.rmseStandardized, 2)} · dernière observation {formatNumberFr(factor.backtest.raggedEdgeEmissions.lastObservation.rmseStandardized, 2)}</span><span className={factor.backtest.raggedEdgeEmissions.dynamicFactor.maeStandardized > factor.backtest.raggedEdgeEmissions.lastObservation.maeStandardized ? 'text-amber-300' : 'text-[#5EEAD4]'}>{factor.backtest.raggedEdgeEmissions.dynamicFactor.maeStandardized > factor.backtest.raggedEdgeEmissions.lastObservation.maeStandardized ? 'Le repère naïf reste meilleur' : 'Le facteur améliore le repère naïf'}</span></div>
            </article>
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Transitions du HMM multivarié</h3><p className="mt-1 text-xs text-[#8290A0]">Probabilités conditionnelles pour le prochain mois.</p><div className="mt-3 space-y-2">{multiRegimes.states.map((state, i) => <div key={state.id} className="rounded-lg bg-white/[.035] p-2"><div className="flex justify-between gap-2 text-xs"><b>{state.label}</b><span>{formatNumberFr(multiRegimes.current.nextMonthConditionalRegimeProbabilities[i] * 100, 1)} %</span></div><div className="mt-1 h-1.5 rounded bg-white/10"><div className="h-full rounded bg-[#5EEAD4]" style={{ width: `${multiRegimes.current.nextMonthConditionalRegimeProbabilities[i] * 100}%` }} /></div><p className="mt-1 text-[10px] text-[#8290A0]">Durée moyenne estimée : {formatNumberFr(state.expectedMonths, 1)} mois</p></div>)}</div></article>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <BacktestTile title="HMM luminosité VIIRS" metric={`${nightRegimes.backtest.HMMWins}/${nightRegimes.backtest.forecastMonths} fenêtres gagnées`} detail={`Log-vraisemblance prédictive : ${formatNumberFr(nightRegimes.backtest.meanLogDensity.HMM, 2)} · référence gaussienne : ${formatNumberFr(nightRegimes.backtest.meanLogDensity.GaussianBenchmark, 2)}`} warn />
            <BacktestTile title="HMM multivarié" metric="33/40 fenêtres · K = 3" detail="Log-vraisemblance prédictive : −5,885 · référence : −6,703 · périodes de test 2022–2025." />
          </div>
        </section>
        <section id="indicateurs" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="01 · Situation observée" title="Repères économiques" description="La fréquence varie selon la source : annuelle pour le PIB, trimestrielle pour l’emploi et mensuelle pour les prix." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={<Building2 size={17} />} label="PIB régional nominal" value={`${formatIntegerFr(results.officialKpis.gdp_nominal_mdh)} MDH`} meta="2024 · comptes régionaux HCP" status="Officiel · annuel" />
            <MetricCard icon={<Activity size={17} />} label="Croissance réelle régionale" value={`${formatNumberFr(results.officialKpis.gdp_real_growth_pct, 1)} %`} meta="2024 · agrégat régional publié" status="Officiel · annuel" />
            <MetricCard icon={<BriefcaseBusiness size={17} />} label="Chômage strict" value={`${formatNumberFr(results.officialKpis.unemployment_pct, 1)} %`} meta={`T3 2026 · ${results.officialKpis.unemployment_period}`} status="HCP · trimestre" />
            <MetricCard icon={<Ship size={17} />} label="Tanger Med · marchandises" value={`${formatNumberFr(tangerMedYtd?.value ?? results.officialKpis.port.value / 1e6, 0)} Mt`} meta="Jan.–sept. 2026 · +7 % sur un an" status="Autorité portuaire · flux" />
            {results.officialKpis.ipc_cities && Object.entries(results.officialKpis.ipc_cities).map(([name, row]) => <MetricCard key={name} icon={<Activity size={17} />} label={`IPC général · ${cap(name)}`} value={formatNumberFr(row.value, 1)} meta={`Oct. 2026 · ${row.monthly_pct > 0 ? '+' : ''}${formatNumberFr(row.monthly_pct, 1)} % mensuel · base 2017=100`} status="HCP · observé" />)}
            <MetricCard icon={<Sparkles size={17} />} label="Nuitées touristiques" value={`${formatNumberFr(results.officialKpis.tourism.nights / 1e6, 2)} M`} meta="2025 · +14,4 % sur un an" status="Officiel · provisoire" />
            <MetricCard icon={<Building2 size={17} />} label="Créations d’entreprises" value={formatIntegerFr(results.officialKpis.business.value)} meta="Jan.–août 2026 · cumul calculé OMPIC" status="Calcul dérivé" />
          </div>
          <p className="text-xs text-[#8290A0]">PIB nominal et croissance : comptes HCP 2024. Les données annuelles disponibles ne justifient pas une prévision mensuelle du PIB TTA.</p>
        </section>

        <section className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(330px,.8fr)]">
          <div className={`${darkCard} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <SectionTitle eyebrow="02 · Horizon 3 mois" title="Prévision expérimentale de l’IPC" description={`Indice général des prix à la consommation · base ${snapshot.baseYear}=100 · origine ${monthLabel(snapshot.origin)}.`} />
              <label className="grid gap-1 text-xs text-[#AAB6C4]">Ville<select value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)} className="rounded-lg border border-white/10 bg-[#111C26] px-3 py-2 text-sm text-white"><option value="">Toutes</option>{cities.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {cityRows.map((city) => <article key={city.name} className="rounded-xl border border-white/10 bg-[#091018] p-3">
                <div className="flex justify-between gap-2"><h3 className="font-medium">{city.name}</h3><span className="text-[10px] text-[#AAB6C4]">HCP · mensuel</span></div>
                <p className="mt-2 text-xs text-[#AAB6C4]">Dernier observé · {monthLabel(city.observed.at(-1)!.month)}</p><p className="text-2xl font-semibold tabular-nums text-[#5EEAD4]">{formatNumberFr(city.observed.at(-1)!.value, 1)}</p>
                <div className="mt-3 space-y-2">{(forecastData.cities.find((x) => x.city === city.name)?.forecast ?? city.forecast.map((p) => ({ date: p.month, value: p.value, lo80: null, hi80: null }))).map((p) => <div key={p.date} className="grid grid-cols-[1fr_auto] gap-2 border-t border-white/5 pt-2 text-xs"><span>{monthLabel(p.date)}</span><b className="tabular-nums">{formatNumberFr(p.value, 1)} {p.lo80 !== null && p.hi80 !== null && <small className="font-normal text-[#8290A0]">[80 %: {formatNumberFr(p.lo80, 1)}–{formatNumberFr(p.hi80, 1)}]</small>}</b></div>)}</div>
                <p className="mt-3 text-[11px] text-[#AAB6C4]">Modèle retenu : <b className="text-white">{city.selectedModel === 'naive' ? modelLabel.naive : city.selectedModel === 'seasonal' ? modelLabel.seasonal : modelLabel.ridge}</b></p>
              </article>)}
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {cityRows.map((city) => <div key={city.name} className="rounded-xl border border-white/10 p-3"><h4 className="text-xs font-semibold">Backtest · {city.name}</h4><p className="mt-1 text-[11px] text-[#AAB6C4]">MAE en points d’indice · {city.backtestOrigins} origines temporelles · {monthLabel(city.backtestStart)}–{monthLabel(city.backtestEnd)}</p><div className="mt-2 space-y-1">{city.scores.map((s) => <div key={s.model} className={`flex justify-between text-xs ${s.model === city.selectedModel ? 'text-[#5EEAD4]' : 'text-[#AAB6C4]'}`}><span>{modelLabel[s.model]}{s.model === city.selectedModel ? ' · retenu' : ''}</span><b>{formatNumberFr(s.mae, 2)}</b></div>)}</div></div>)}
            </div>
            <p className="mt-3 text-xs text-[#8290A0]">Intervalles probabilistes à 80 %. Il s’agit de l’indice, pas du taux d’inflation. Les erreurs passées ne garantissent pas les performances futures.</p>
          </div>
          <aside className={`${darkCard} p-4 sm:p-5`}>
            <p className="text-xs uppercase tracking-[.14em] text-[#FBBF24]">Lecture décisionnelle</p><h2 className="mt-1 font-serif text-xl">Ce que les données permettent aujourd’hui</h2>
            <ul className="mt-4 space-y-3 text-sm text-[#C5CFD9]">
              <li>• Un suivi de prix mensuel et un backtest reproductible pour trois villes.</li>
              <li>• Une lecture structurelle de l’industrie par province via le CEE 2023–24.</li>
              <li>• Des signaux portuaires, satellitaires et d’enquête pour contextualiser la conjoncture.</li>
              <li>• Une carte de flux domicile–travail modélisés, articulée au coût carburant.</li>
            </ul>
            <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs leading-relaxed text-[#E6D7B2]"><TriangleAlert size={15} className="mr-1 inline" />Pas encore de prévision TTA validée du PIB, de l’emploi, du chômage ou de l’inflation totale. Les proxys ne remplacent pas ces statistiques.</div>
          </aside>
        </section>

        <section id="territoire" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="03 · Exploration spatiale" title="Carte de l’activité, des pôles et des mobilités" description="Basculer entre les emplois industriels CEE et pôles portuaires, les flux domicile–travail estimés, et les stations OSM." />
          <div className={`${darkCard} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-3 sm:px-4">
              <div className="flex flex-wrap gap-2">{([
                ['industry-port', 'Industrie & ports'], ['employee-flows', 'Flux domicile–travail'], ['stations', 'Stations carburant'],
              ] as [MapLayer, string][]).map(([id, label]) => <button key={id} onClick={() => setMapLayer(id)} className={`rounded-lg px-3 py-2 text-xs ${mapLayer === id ? 'bg-[#0F766E] text-white' : 'bg-white/5 text-[#AAB6C4] hover:bg-white/10'}`}>{label}</button>)}</div>
              <div className="flex gap-2">{onOpenMap && <button onClick={() => onOpenMap(mapLayer === 'stations' ? 'employee-flows' : mapLayer)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#5EEAD4]">Ouvrir la carte détaillée ↗</button>}</div>
            </div>
            <div className="grid lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,.7fr)]">
              <div className="min-h-[390px] sm:min-h-[520px]"><RealLeafletMap zoomedProvince={null} onSelectProvince={(id) => setProvince(PROVINCES.find((p) => p.id === id)?.name ?? '')} basemapStyle={basemap} onChangeBasemapStyle={setBasemap} provinceStyles={provinceStyles} lines={lines} markers={markers} showProvinceLabels customBounds={[[34.55, -6.7], [36.1, -3.4]]} heightClass="h-[390px] sm:h-[520px]" ariaLabel="Carte économique de Tanger-Tétouan-Al Hoceïma" /></div>
              <aside className="border-t border-white/10 p-4 lg:border-l lg:border-t-0">
                <label className="grid gap-1 text-xs text-[#AAB6C4]">Diagnostic provincial<select value={province} onChange={(e) => setProvince(e.target.value)} className="rounded-lg border border-white/10 bg-[#111C26] px-3 py-2 text-sm text-white">{industry.provinces.map((p) => <option key={p.province}>{p.province}</option>)}</select></label>
                {(() => { const p = industry.provinces.find((row) => normalize(row.province) === normalize(province)) ?? industry.provinces[0]; return <>
                  <h3 className="mt-4 font-serif text-2xl">{p.province}</h3><p className="mt-1 text-xs text-[#8290A0]">HCP · CEE 2023–2024 · emploi permanent</p>
                  <div className="mt-4 grid grid-cols-2 gap-2"><SmallStat label="Emplois permanents" value={formatIntegerFr(p.permanentJobs)} /><SmallStat label="Emplois industriels" value={formatIntegerFr(p.industrialJobs)} /><SmallStat label="Part des emplois industriels TTA" value={`${formatNumberFr(p.regionalIndustrialJobsSharePct, 1)} %`} /><SmallStat label="Quotient de localisation" value={formatNumberFr(p.industryLq, 2)} /></div>
                  <p className="mt-3 text-xs leading-relaxed text-[#AAB6C4]">Le LQ compare le poids de l’industrie dans l’emploi de la province à son poids dans l’emploi CEE régional. Supérieur à 1 : spécialisation relative dans le champ couvert.</p>
                  <p className="mt-3 rounded-lg bg-white/5 p-3 text-xs leading-relaxed text-[#D1D9E2]">{p.province === 'Tanger-Assilah' ? `${formatNumberFr(industrialShareTopTwo, 1)} % des emplois industriels CEE se concentrent dans les deux premières provinces. Le CEE décrit l’emploi des établissements enquêtés; il ne localise pas les emplois par usine.` : `Cette province regroupe ${formatNumberFr(p.regionalIndustrialJobsSharePct, 1)} % de l’emploi industriel CEE régional.`}</p>
                  <p className="mt-3 text-[11px] text-[#8290A0]">Les symboles de sites sont des repères cartographiques; seuls les totaux provinciaux CEE sont chiffrés. Les couleurs reflètent la part régionale de l’emploi industriel CEE.</p>
                </>; })()}
              </aside>
            </div>
          </div>
        </section>

        <section id="secteurs" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="04 · Structure productive" title="Industrie, automobile et ports" description="CEE régional, spécialisation provinciale, conjoncture récente et trafic portuaire; les géographies nationales sont signalées." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={<Building2 size={17} />} label="Emplois industriels CEE" value={formatIntegerFr(regionalIndustry.industrialJobs)} meta="TTA · 2023–2024" status="HCP officiel" />
            <MetricCard icon={<Building2 size={17} />} label="Établissements industriels" value={formatIntegerFr(regionalIndustry.industrialEstablishments)} meta="Champ CEE · régional" status="HCP officiel" />
            <MetricCard icon={<Anchor size={17} />} label="Tanger Med · T3 2026" value={`${formatIntegerFr(tangerMedQuarter?.value ?? 43)} Mt`} meta="127 Mt cumulés jan.–sept. · +7 %" status="Opérateur portuaire" />
            <MetricCard icon={<Ship size={17} />} label="Ports du groupe ANP · T3" value={`${formatNumberFr((acquired.anpQ3.find((r) => r.indicator === 'anp_port_traffic' && r.period === '2026-Q3')?.value ?? 0) / 1e6, 1)} Mt`} meta="−7,5 % sur un an · périmètre ANP national" status="Hors Tanger Med" />
          </div>
          <div className={`${darkCard} p-3 sm:p-4`}><IndustryPortObservatory selectedProvince={province} onSelectProvince={setProvince} /></div>
          <div className="grid gap-3 lg:grid-cols-2">
            <article className={`${darkCard} p-4`}><h3 className="flex items-center gap-2 font-medium"><Activity size={16} className="text-[#5EEAD4]" />Conjoncture manufacturière · enquête HCP</h3><p className="mt-1 text-xs text-[#8290A0]">T4 2026 = attentes déclarées par les entreprises à l’échelle nationale, pas un indice de production observé en TTA.</p><div className="mt-4 grid grid-cols-3 gap-2">{surveyQ4.filter((r) => ['hausse', 'stabilite', 'baisse'].includes(r.response_category)).map((r) => <div key={r.response_category} className="rounded-lg bg-white/5 p-3"><p className="text-[11px] text-[#AAB6C4]">{r.response_category === 'hausse' ? 'Anticipent une hausse' : r.response_category === 'baisse' ? 'Anticipent une baisse' : 'Anticipent la stabilité'}</p><p className="mt-1 text-xl font-semibold text-[#FBBF24]">{formatNumberFr(r.value_percent ?? 0, 0)} %</p></div>)}</div><p className="mt-3 text-[11px] text-[#8290A0]">Source : enquête de conjoncture HCP, bilan T3 et prévisions T4 2026. L’enquête couvre le Maroc; elle n’est pas ventilée TTA.</p></article>
            <article className={`${darkCard} p-4`}><h3 className="flex items-center gap-2 font-medium"><Activity size={16} className="text-[#5EEAD4]" />Prix à la production industrielle · HCP</h3><p className="mt-1 text-xs text-[#8290A0]">Octobre 2026 · branches nationales pertinentes (base 2018=100), en signal amont; aucun IPPI propre à la TTA n’est fourni ici.</p><div className="mt-3 max-h-52 overflow-auto"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-[#0D151D] text-[#8290A0]"><tr><th className="py-2">Branche nationale</th><th className="px-2 text-right">Indice</th><th className="px-2 text-right">Var. mois</th></tr></thead><tbody>{relevantIppi.map((r) => <tr key={r.branch} className="border-t border-white/5"><td className="py-2 pr-2">{r.branch}</td><td className="px-2 text-right">{formatNumberFr(r.value ?? 0, 1)}</td><td className="px-2 text-right">{r.monthlyChangePct === null ? '—' : `${formatNumberFr(r.monthlyChangePct, 1)} %`}</td></tr>)}</tbody></table></div><p className="mt-2 text-[11px] text-[#8290A0]">Les indices de prix de production ne mesurent ni les volumes industriels locaux ni le chiffre d’affaires des usines de la région.</p></article>
          </div>
        </section>

        <section id="mobilite" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="05 · Travail & accessibilité" title="Mobilité des actifs et coût carburant" description="Partir des marges observées RGPH/CEE, puis simuler la répartition spatiale avec WorldPop, les emplois et les distances." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={<BriefcaseBusiness size={17} />} label="Actifs occupés résidents" value={formatIntegerFr(employeeFlows.observed.rgphEmployedResidents)} meta="RGPH 2024 · TTA" status="Observé officiel" />
            <MetricCard icon={<Building2 size={17} />} label="Emplois permanents CEE" value={formatIntegerFr(employeeFlows.observed.ceePermanentJobs)} meta="Établissements couverts · 2023–24" status="Observé officiel" />
            <MetricCard icon={<TrainFront size={17} />} label="Transport employeur" value={`${formatNumberFr(employeeFlows.observed.modeSharesPct['Transport employeur'], 1)} %`} meta="Mode déclaré au recensement" status="RGPH · observé" />
            <MetricCard icon={<Fuel size={17} />} label="Stations cartographiées" value={formatIntegerFr(employeeFlows.observed.osmFuelStations)} meta="OSM · localisation uniquement" status="Donnée non institutionnelle" />
          </div>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,.9fr)]">
            <div className={`${darkCard} p-4`}><h3 className="font-medium">Modes de déplacement déclarés · RGPH</h3><p className="mt-1 text-xs text-[#8290A0]">Part des actifs occupés selon le mode principal déclaré.</p><div className="mt-4 space-y-2">{modeRows.slice(0, 7).map(([mode, value]) => <div key={mode} className="grid grid-cols-[minmax(100px,1fr)_2fr_42px] items-center gap-2 text-xs"><span>{clean(mode)}</span><div className="h-2 rounded-full bg-white/5"><div className="h-full rounded-full bg-[#2DD4BF]" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div><b className="text-right tabular-nums">{formatNumberFr(value, 1)}%</b></div>)}</div></div>
            <div className={`${darkCard} p-4`}><h3 className="font-medium">Flux et pression carburant : ce qui est estimé</h3><p className="mt-2 text-sm leading-relaxed text-[#C5CFD9]">L’algorithme gravitaire distribue les actifs RGPH entre communes et emplois CEE selon la distance et l’attractivité des pôles. Il respecte les marges; ce n’est pas un relevé de trajets individuels.</p><div className="mt-3 grid grid-cols-2 gap-2"><SmallStat label="Origines communales modélisées" value={formatIntegerFr(employeeFlows.model.communeMatchCount)} /><SmallStat label="Sections routières CNER" value={formatIntegerFr(employeeFlows.observed.cnerRoadSections)} /><SmallStat label="TMJA moyen observé" value={formatIntegerFr(employeeFlows.observed.cnerTmjaMean)} /><SmallStat label="Diesel simulé / jour" value={commuteLiters ? `${formatIntegerFr(Math.round(commuteLiters))} L` : 'Voir carte de mobilité'} /></div><p className="mt-3 text-xs text-[#8290A0]">Le carburant est une sensibilité aller-retour (7 L/100 km, 1,3 personne/voiture, part voiture RGPH); le prix national ne donne pas les ventes locales. Pas de vitesse trafic, GPS de navettes ni fréquentation des stations.</p></div>
          </div>
          <div className={`${darkCard} flex flex-wrap items-center justify-between gap-3 p-4`}><div><h3 className="font-medium">Voir les trajets, pôles et stations sur la carte</h3><p className="mt-1 text-xs text-[#8290A0]">Les trajets visibles restent activables; ils sont des liaisons gravitaires en ligne droite.</p></div>{onOpenMap && <button onClick={() => onOpenMap('employee-flows')} className="rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-medium">Ouvrir la carte mobilité →</button>}</div>
          <div className={`${darkCard} p-4`}><h3 className="font-medium">Concentration spatiale des actifs occupés</h3><p className="mt-1 text-sm text-[#AAB6C4]">Moran global I = {formatNumberFr(employeeFlows.spatialDiagnostics.globalMoranI, 3)} · p empirique {formatNumberFr(employeeFlows.spatialDiagnostics.globalPUpperTail, 3)} · {employeeFlows.spatialDiagnostics.permutations} permutations · {employeeFlows.spatialDiagnostics.communesWithNeighbors} communes.</p><p className="mt-1 text-xs text-[#8290A0]">Calcul spatial exploratoire sur la densité des actifs occupés résidents (RGPH), pondération par contiguïté. Il décrit la concentration résidentielle, pas la localisation des emplois ni les causes. Aucun cluster local significatif après correction FDR dans ce calcul.</p></div>
        </section>

        <section id="choc-emploi" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="Scénario interactif · allocation spatiale" title="Choc d’emploi industriel et exposition des actifs" description="Répartition indicative par province d’origine, à partir des flux domicile–travail et des emplois industriels CEE." />
          <div className={`${darkCard} p-4 sm:p-5`}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.7fr)]">
              <div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs text-[#AAB6C4]">Pôle destinataire<select value={shockDestination} onChange={(e) => setShockDestination(e.target.value)} className="rounded-lg border border-white/10 bg-[#111C26] px-3 py-2 text-sm text-white"><option>Toute la région</option>{industry.provinces.map((row) => <option key={row.province}>{row.province}</option>)}</select></label>
                  <label className="grid gap-1 text-xs text-[#AAB6C4]">Variation simulée de l’emploi industriel CEE : {shockPct > 0 ? '+' : ''}{shockPct} %<input type="range" min="-30" max="30" step="1" value={shockPct} onChange={(e) => setShockPct(Number(e.target.value))} className="mt-3 accent-rose-400"/><span className="flex justify-between text-[10px]"><span>−30 %</span><span>0 %</span><span>+30 %</span></span></label>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2"><SmallStat label="Emplois exposés simulés" value={formatIntegerFr(Math.round(shockExposure.reduce((sum, row) => sum + row.jobs, 0)))} /><SmallStat label="Provinces d’origine" value={formatIntegerFr(shockExposure.length)} /></div>
                <div className="mt-4 overflow-auto"><table className="w-full text-left text-xs"><thead className="text-[#8290A0]"><tr><th className="py-2">Province de résidence</th><th className="text-right">Variation estimée</th></tr></thead><tbody>{shockExposure.map((row) => <tr key={row.province} className="border-t border-white/5"><td className="py-2">{row.province}</td><td className={`text-right tabular-nums ${row.jobs < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{row.jobs > 0 ? '+' : ''}{formatIntegerFr(Math.round(row.jobs))}</td></tr>)}</tbody></table></div>
              </div>
              <div className="rounded-xl border border-rose-300/15 bg-rose-300/5 p-4"><h3 className="flex items-center gap-2 font-medium">{shockPct < 0 ? <TrendingDown size={17} className="text-rose-300"/> : <TrendingUp size={17} className="text-emerald-300"/>}Carte d’exposition simulée</h3><p className="mt-2 text-sm text-[#C5CFD9]">Les provinces en rose indiquent les principales zones de résidence exposées pour les pôles sélectionnés.</p><button onClick={() => setMapLayer('employee-flows')} className="mt-3 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-medium">Afficher sur la carte des flux</button><p className="mt-4 text-[11px] leading-relaxed text-[#8290A0]">Le scénario applique la variation à la part industrielle CEE de la province de destination, puis la répartit selon la matrice gravitaire. Il s’agit d’une exposition modélisée, pas d’un décompte de licenciements.</p></div>
            </div>
          </div>
        </section>
        <details className="group rounded-2xl border border-white/10 bg-[#111922] p-4 sm:p-5">
          <summary className="cursor-pointer list-none font-medium text-[#E2E8F0]">Outils territoriaux complémentaires déjà disponibles <span className="ml-2 text-xs text-[#8290A0]">Pouvoir d’achat MRE · séries EVP/AIS · marchés publics</span><span className="float-right text-[#5EEAD4] group-open:rotate-90">›</span></summary>
          <p className="mt-2 mb-4 text-xs text-[#8290A0]">Ces analyses gardent leurs méthodes et périmètres d’origine. Ouvrir pour consulter le calculateur, les séries et le classement des marchés.</p>
          <div className="rounded-xl bg-[#FAF8F4] text-[#1A1917] p-2 sm:p-4">
            <TerritorialEconomyView
              onOpenAisMap={() => onOpenMap?.('ais')}
              onOpenResearch={() => onOpenCostOfLiving?.()}
              onOpenOverview={() => onOpenOverview?.()}
            />
          </div>
        </details>

        <section id="menages-ressources-territoire" className="scroll-mt-5 space-y-3">
          <SectionTitle eyebrow="INDICATEURS TRANSVERSAUX · SOURCES DÉJÀ ACQUISES" title="Prix, eau, récoltes et économie locale" description="Ces mesures du tableau Coût de la vie sont maintenant rapprochées des signaux économiques et territoriaux. Elles restent des indicateurs complémentaires, chacune à son échelle et sa date." />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {(() => { const water = costData.WATER_ZONES.find((z) => z.id === 'larache-ouezzane') ?? costData.WATER_ZONES[0]; const result = computeWaterReserveDays(water); return <article className={`${darkCard} p-4`}><p className="text-[10px] uppercase tracking-wide text-sky-300">Eau potable · calcul dérivé</p><h3 className="mt-1 font-medium">Réserve théorique · {water.name}</h3><p className="mt-3 font-mono text-2xl text-sky-200">{formatIntegerFr(result.days)} jours</p><p className="mt-1 text-[10px] text-[#AAB6C4]">{formatNumberFr(water.reserveMm3, 2)} Mm³ ÷ besoin annuel estimé · relevé {water.snapshotDate}</p><p className="mt-2 text-[9px] leading-relaxed text-[#8290A0]">Rapport de stock au besoin potable modélisé. Ce n’est ni une prévision de pénurie ni une disponibilité industrielle.</p></article>; })()}
            {(() => { const info = costData.CEREAL_CAMPAIGN_INFO; return <article className={`${darkCard} p-4`}><p className="text-[10px] uppercase tracking-wide text-amber-300">Agriculture · estimation</p><h3 className="mt-1 font-medium">Rendement céréalier régional</h3><p className="mt-3 font-mono text-2xl text-amber-200">{formatNumberFr(info.regionEstimatedQxHa, 1)} qx/ha</p><p className="mt-1 text-[10px] text-[#AAB6C4]">Campagne {info.campaignLabel} · moyenne de référence {formatNumberFr(info.regionAverageQxHa, 1)} qx/ha</p><p className="mt-2 text-[9px] leading-relaxed text-[#8290A0]">Modèle pluie–rendement HCP/CHIRPS ; corrélation de validation déclarée r={formatNumberFr(info.correlation, 2)}. Estimation, pas résultat officiel de campagne.</p></article>; })()}
            {(() => { const result = computeLandConsumptionRatio(costData.LAND_CONSUMPTION_REGION); return <article className={`${darkCard} p-4`}><p className="text-[10px] uppercase tracking-wide text-teal-300">Urbanisation · calcul dérivé</p><h3 className="mt-1 font-medium">Consommation des terres</h3><p className="mt-3 font-mono text-2xl text-teal-200">{formatNumberFr(result.ratio ?? 0, 2)}×</p><p className="mt-1 text-[10px] text-[#AAB6C4]">Bâti {formatNumberFr(result.builtAnnualPct, 2)} %/an · population {formatNumberFr(result.popAnnualPct, 2)} %/an · 2015–2025</p><p className="mt-2 text-[9px] leading-relaxed text-[#8290A0]">Ratio des rythmes de croissance spatiale et démographique. Le niveau régional peut masquer les écarts entre communes.</p></article>; })()}
            <article className={`${darkCard} p-4`}><p className="text-[10px] uppercase tracking-wide text-violet-300">Financement · indicateur bancaire</p><h3 className="mt-1 font-medium">Crédits / dépôts régionaux</h3><p className="mt-3 font-mono text-2xl text-violet-200">{formatNumberFr(computeCreditDepositRatio({ depositsBDh: costData.BANKING_REGION_SUMMARY.totalDepositsBDh, creditsBDh: costData.BANKING_REGION_SUMMARY.totalCreditsBDh }), 1)} %</p><p className="mt-1 text-[10px] text-[#AAB6C4]">{formatNumberFr(costData.BANKING_REGION_SUMMARY.totalCreditsBDh, 1)} / {formatNumberFr(costData.BANKING_REGION_SUMMARY.totalDepositsBDh, 1)} Md DH · {costData.BANKING_REGION_SUMMARY.dateLabel}</p><p className="mt-2 text-[9px] leading-relaxed text-[#8290A0]">Indicateur territorial d’intermédiation, pas mesure directe du revenu ou de l’épargne des ménages.</p></article>
          </div>
          <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Offres d’emploi ANAPEC</h3><p className="mt-1 text-sm text-amber-200">Série régionale exploitable non branchée</p><p className="mt-2 text-[10px] leading-relaxed text-[#8290A0]">La plateforme ne calcule donc pas encore le ratio offres / population active. Les offres en ligne devront être archivées et dédoublonnées par date, métier et lieu avant d’en faire un signal conjoncturel.</p></article>
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Comment lire ensemble ces signaux ?</h3><p className="mt-2 text-[10px] leading-relaxed text-[#AAB6C4]">Une hausse du coût du carburant peut peser sur les trajets simulés ; un déficit de pluie peut contextualiser le rendement agricole ; la croissance du bâti décrit la pression urbaine ; crédits/dépôts renseignent le financement local. Ces indicateurs ont des fréquences et périmètres différents : ils éclairent le diagnostic, sans établir à eux seuls une causalité sur l’IPC ou l’emploi.</p></article>
          </div>
        </section>

        <section id="prix-chocs" className="scroll-mt-4 space-y-3">
          <SectionTitle eyebrow="06 · Prix, risques et scénarios" title="Signaux rapides et tests de chocs" description="Les chocs mondiaux sont des variables de contexte. Les curseurs n’estiment pas une transmission causale à l’inflation ou à l’emploi local." />
          <div className={`${darkCard} p-4 sm:p-6 text-[#E2E8F0]`}><EconomySignals /></div>
          <div className={`${darkCard} p-4 sm:p-6 text-[#E2E8F0]`}><FuelPriceSection /></div>
          <div className={`${darkCard} p-4 sm:p-5`}><h3 className="font-serif text-xl">Sources acquises à lire avec leur bonne géographie</h3><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><SourceTile title="HCP IPPI · oct. 2026" text="Indice producteur industriel national, signal amont."/><SourceTile title="Enquête HCP · T3/T4 2026" text="Bilan et intentions nationales des entreprises, pas production observée."/><SourceTile title="Tanger Med · T3 2026" text="Tonnage, revenus et autres métriques de l’opérateur portuaire."/><SourceTile title="Groupe ANP · T3 2026" text="Trafic portuaire national, distinct du périmètre Tanger Med."/><SourceTile title="FAO · indice mondial" text="Indice mondial des prix alimentaires pour contrôler les chocs externes."/><SourceTile title="VIIRS / Sentinel-5P" text="Proxys spatiaux d’activité et de pollution; couverture et qualité variables."/><SourceTile title="World Bank / comparateurs" text="Références externes candidates, à harmoniser avant transfert de modèle."/><SourceTile title="Statistics Denmark" text="Référence méthodologique HCP–Danemark; pas un jumeau économique."/></div><div className="mt-4 rounded-xl border border-white/10 bg-[#091018] p-3"><p className="text-xs font-medium text-[#E2E8F0]">FAO · indice mondial des prix alimentaires · {faoLatest[0]?.period}</p><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{faoLatest.map((row) => <div key={row.indicator} className="rounded-lg bg-white/5 p-2"><p className="text-[10px] text-[#AAB6C4]">{row.indicator}</p><p className="text-sm font-semibold text-[#5EEAD4]">{formatNumberFr(row.value ?? 0, 1)}</p></div>)}</div><p className="mt-2 text-[10px] text-[#8290A0]">Base 2014–2016=100 · source FAO · repère mondial, pas prix de détail marocains.</p></div><p className="mt-3 text-xs text-[#8290A0]">Les indices et séries externes acquis sont des contrôles et signaux avancés; ils ne deviennent pas automatiquement des observations économiques régionales.</p></div>
          <div className="grid gap-3 xl:grid-cols-3">
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Industrie marocaine · HCP</h3><p className="mt-1 text-xs text-[#8290A0]">Indices nationaux (2017=100), dernière observation T2 2026.</p><div className="mt-3 space-y-2">{['automotive_industry', 'textile_manufacturing', 'clothing_industry'].map((indicator) => { const rows = acquired.nationalMacro.filter((r) => r.indicator === indicator).slice(-6); const latest = rows.at(-1); return <div key={indicator}><div className="flex justify-between text-xs"><span>{indicator === 'automotive_industry' ? 'Automobile' : indicator === 'textile_manufacturing' ? 'Textile' : 'Habillement'}</span><b>{formatNumberFr(latest?.value ?? 0, 1)}</b></div><div className="mt-1 flex h-7 items-end gap-1">{rows.map((r) => <span key={r.period} title={`${r.period}: ${formatNumberFr(r.value ?? 0, 1)}`} className="flex-1 rounded-t bg-[#2DD4BF]/70" style={{ height: `${Math.max(8, Math.min(100, (r.value ?? 0) / 2))}%` }} />)}</div><p className="text-[9px] text-[#8290A0]">{rows.map((r) => r.period.slice(2)).join(' · ')}</p></div>; })}</div><p className="mt-3 text-[10px] text-[#8290A0]">Séries HCP nationales de production industrielle; elles contextualisent la filière automobile et textile, sans ventilation régionale.</p></article>
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Emploi déclaré · CNSS</h3><p className="mt-1 text-xs text-[#8290A0]">Effectifs déclarés en TTA, stock annuel; ne couvre pas tout l’emploi.</p>{acquired.cnssTta.map((r) => <div key="cnss-tta" className="mt-3 grid grid-cols-2 gap-2"><SmallStat label="Salariés déclarés · 2021 → 2022" value={`${formatIntegerFr(r.employees2021 ?? 0)} → ${formatIntegerFr(r.employees2022 ?? 0)}`} /><SmallStat label="Employeurs · 2021 → 2022" value={`${formatIntegerFr(r.employers2021 ?? 0)} → ${formatIntegerFr(r.employers2022 ?? 0)}`} /><SmallStat label="Masse salariale annuelle / salarié · 2021" value={`${formatIntegerFr(r.payrollPerWorker2021 ?? 0)} DH`} /><SmallStat label="Masse salariale annuelle / salarié · 2022" value={`${formatIntegerFr(r.payrollPerWorker2022 ?? 0)} DH`} /></div>)}<p className="mt-3 text-[10px] text-[#8290A0]">CNSS 2021–2022, régional. Ce n’est pas le chômage, le revenu médian ou un flux récent.</p></article>
            <article className={`${darkCard} p-4`}><h3 className="font-medium">Économies régionales comparables · Eurostat</h3><p className="mt-1 text-xs text-[#8290A0]">PIB régional par habitant en standards de pouvoir d’achat, % moyenne UE, 2024.</p><div className="mt-3 space-y-1.5">{acquired.eurostatRegionalGdpPps.filter((r) => /Andalusia|Algarve|North, Portugal|South-East, Romania|Capital Region, Denmark/.test(r.region)).map((r) => <div key={r.region} className="flex justify-between gap-2 text-xs"><span>{r.region}</span><b>{formatNumberFr(r.value ?? 0, 0)} <small className="font-normal text-[#8290A0]">(% UE)</small></b></div>)}</div><p className="mt-3 text-[10px] text-[#8290A0]">Écarts de définitions et niveaux de prix : comparateur structurel seulement. Ne pas transférer directement les coefficients au TTA.</p></article>
          </div>
          <article className={`${darkCard} p-4`}><h3 className="font-medium">Référence conjoncturelle · croissance annuelle du PIB (Banque mondiale)</h3><p className="mt-1 text-xs text-[#8290A0]">Dernière année disponible par pays, selon les valeurs présentes dans le panel acquis; millésime affiché pour chaque pays.</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{acquired.worldBankLatest.filter((r) => r.indicatorCode === 'NY.GDP.MKTP.KD.ZG' && ['Morocco', 'Turkiye', 'Tunisia', 'Portugal', 'Spain', 'Romania', 'Viet Nam', 'Denmark'].includes(r.country)).map((r) => <div key={r.country} className="rounded-lg bg-white/5 p-3"><p className="text-[10px] text-[#AAB6C4]">{r.country} · {r.year}</p><p className="mt-1 text-base font-semibold text-[#5EEAD4]">{formatNumberFr(r.value ?? 0, 1)} %</p></div>)}</div><p className="mt-2 text-[10px] text-[#8290A0]">Comparaison nationale annuelle pour explorer des chocs communs; ces pays ne sont pas encore intégrés comme économies témoins dans les modèles TTA.</p></article>
        </section>


        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-[11px] text-[#8290A0]"><span>TerraPulse AI · Observatoire économique TTA · données acquises au {acquired.generatedAt}</span><span>Dernier paquet de sources : HCP, ANP, Tanger Med, FAO · statut provisoire selon source</span></footer>
      </div>
    </main>
  );
}

function normalize(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '-').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function cap(value: string) { return value.split(' ').map((x) => x ? x[0].toUpperCase() + x.slice(1) : '').join(' '); }
function clean(value: string) { return value.replace('Ã€ pied', 'À pied').replace('MÃ©tro', 'Métro').replace('vÃ©lo', 'vélo').replace('TÃ©touan', 'Tétouan').replace('Mâ€™diq', 'M’diq').replace('â€™', '’').replace('Ã©', 'é').replace('Ã¨', 'è'); }

function Badge({ children, tone }: { children: string; tone: 'green' | 'blue' | 'amber' | 'violet' }) {
  const cls = { green: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200', blue: 'border-sky-300/20 bg-sky-300/10 text-sky-200', amber: 'border-amber-300/20 bg-amber-300/10 text-amber-200', violet: 'border-violet-300/20 bg-violet-300/10 text-violet-200' }[tone];
  return <span className={`rounded-full border px-2.5 py-1 ${cls}`}>{children}</span>;
}
function SectionTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) { return <div><p className="text-[10px] uppercase tracking-[.18em] text-[#5EEAD4]">{eyebrow}</p><h2 className="mt-1 font-serif text-2xl sm:text-[27px]">{title}</h2><p className="mt-1 max-w-4xl text-sm text-[#AAB6C4]">{description}</p></div>; }
function MetricCard({ icon, label, value, meta, status }: { icon: ReactNode; label: string; value: string; meta: string; status: string }) { return <article className={`${darkCard} p-4`}><div className="flex items-center gap-2 text-xs text-[#AAB6C4]">{icon}<span>{label}</span></div><p className="mt-2 text-2xl font-semibold tabular-nums text-[#5EEAD4]">{value}</p><p className="mt-1 text-xs text-[#AAB6C4]">{meta}</p><p className="mt-3 border-t border-white/5 pt-2 text-[10px] text-[#8290A0]">{status}</p></article>; }
function SmallStat({ label, value }: { label: string; value: string }) { return <div className="rounded-lg bg-white/5 p-2.5"><p className="text-[10px] text-[#8290A0]">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums text-[#E2E8F0]">{value}</p></div>; }
function SourceTile({ title, text }: { title: string; text: string }) { return <article className="rounded-lg border border-white/10 bg-[#091018] p-3"><h4 className="text-xs font-medium text-[#5EEAD4]">{title}</h4><p className="mt-1 text-[11px] leading-relaxed text-[#AAB6C4]">{text}</p></article>; }
function ModelTile({ title, status, text }: { title: string; status: string; text: string }) { return <article className="rounded-xl border border-white/10 bg-[#091018] p-3"><h3 className="font-medium">{title}</h3><p className="mt-1 text-[10px] uppercase tracking-wide text-[#FBBF24]">{status}</p><p className="mt-2 text-xs leading-relaxed text-[#AAB6C4]">{text}</p></article>; }
function ModelResult({ title, value, period, detail, meta, tone = 'green' }: { title: string; value: string; period: string; detail: string; meta: string; tone?: 'green' | 'amber' | 'blue' }) {
  const color = tone === 'amber' ? 'text-amber-300' : tone === 'blue' ? 'text-sky-300' : 'text-[#5EEAD4]';
  return <article className={`${darkCard} p-4`}><p className="text-xs text-[#AAB6C4]">{title}</p><p className={`mt-2 text-xl font-semibold ${color}`}>{value}</p><p className="mt-1 text-[10px] uppercase tracking-wide text-[#8290A0]">{period}</p><p className="mt-3 text-xs text-[#E2E8F0]">{detail}</p><p className="mt-2 border-t border-white/5 pt-2 text-[10px] text-[#8290A0]">{meta}</p></article>;
}
function BacktestTile({ title, metric, detail, warn = false }: { title: string; metric: string; detail: string; warn?: boolean }) {
  return <article className="rounded-xl border border-white/10 bg-[#091018] p-3"><p className="text-[10px] uppercase tracking-wide text-[#8290A0]">Backtest hors échantillon</p><h3 className="mt-1 text-xs text-[#AAB6C4]">{title}</h3><p className={`mt-2 text-lg font-semibold ${warn ? 'text-amber-300' : 'text-[#5EEAD4]'}`}>{metric}</p><p className="mt-1 text-[10px] leading-relaxed text-[#8290A0]">{detail}</p></article>;
}
function FactorChart({ history, forecast }: { history: EconomyPageData['economicEngine']['history']; forecast: EconomyPageData['economicEngine']['forecast'] }) {
  const values = [...history.slice(-30).map((x) => x.index), ...forecast.map((x) => x.index)];
  const x = (i: number) => 8 + i * 584 / Math.max(1, values.length - 1);
  const y = (v: number) => 160 - (v - 80) * 2;
  const path = values.map((v, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(v)}`).join(' ');
  const start = history.slice(-30).length;
  const band = forecast.map((v, i) => `${x(start + i)},${y(v.hi80)}`).join(' ') + ' ' + [...forecast].reverse().map((v, j) => `${x(start + forecast.length - 1 - j)},${y(v.lo80)}`).join(' ');
  return <svg viewBox="0 0 600 180" role="img" aria-label="Historique et prevision du facteur latent avec bande a 80 pour cent" className="mt-3 h-44 w-full overflow-visible"><line x1="8" y1={y(100)} x2="592" y2={y(100)} stroke="#475569" strokeDasharray="4 5"/><text x="10" y={y(100)-5} fill="#8290A0" fontSize="9">Base 100</text><polygon points={band} fill="#2DD4BF" opacity=".12"/><path d={path} fill="none" stroke="#5EEAD4" strokeWidth="2.5"/><line x1={x(start)} y1="10" x2={x(start)} y2="165" stroke="#FBBF24" strokeDasharray="3 4"/><text x="12" y="174" fill="#8290A0" fontSize="9">2023</text><text x="540" y="174" fill="#8290A0" fontSize="9">2026</text><text x={x(start)+4} y="16" fill="#FBBF24" fontSize="9">Prevision</text></svg>;
}
function LimitRow({ label, text }: { label: string; text: string }) { return <div className="rounded-lg border border-white/5 bg-white/[.025] p-3"><h3 className="text-xs font-semibold text-[#D8E1E9]">{label}</h3><p className="mt-1 text-xs leading-relaxed text-[#9AA7B5]">{text}</p></div>; }
