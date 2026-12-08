import { useMemo, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Building2, Droplets, MapPinned, Ship, Users,
} from 'lucide-react';
import { PROVINCES, type ProvinceId } from '../data/ttaData';
import { PROVINCE_SERVICES_DATA } from '../data/territorialServicesData';
import { useEconomyPageData } from '../data/EconomyPageDataContext';
import { useTerritorialResults, growthUrl, type GrowthResponse } from '../hooks/useTerritorialResults';
import { formatIntegerFr, formatNumberFr } from '../utils/formatters';
import type { MapLayerId } from './TerritorialMapView';
import {
  computeCerealYield,
  computePublicProcurementStats,
  computeWaterReserveDays,
  type CerealProvinceModel,
  type ProcurementProvinceStat,
  type WaterZoneData,
} from '../data/costOfLivingData';

type Props = {
  onOpenMap: (layer?: MapLayerId) => void;
  onOpenEconomy: () => void;
  onOpenCostOfLiving: () => void;
  onOpenWater: () => void;
};

type WaterResponse = {
  values?: Array<{ kpi_id?: string; label_fr?: string; value?: number | null; unit?: string; period_end?: string; source?: string }>;
};

const panel = 'rounded-2xl border border-white/10 bg-[#101923]';
const muted = 'text-[#9BAABD]';
const PROVINCE_GEO_IDS: Record<ProvinceId, string> = {
  'tanger-assilah': 'ma:01.511',
  'fahs-anjra': 'ma:01.227',
  'mdiq-fnideq': 'ma:01.573',
  tetouan: 'ma:01.571',
  larache: 'ma:01.331',
  ouezzane: 'ma:01.405',
  chefchaouen: 'ma:01.151',
  'al-hoceima': 'ma:01.051',
};

function normalizeTerritoryName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

type GrowthRow = GrowthResponse['outlook'][number];
function scenarioForProvince(rows: GrowthRow[], id: ProvinceId, name: string) {
  const target = normalizeTerritoryName(name);
  return rows.find((row) => row.geo_id === PROVINCE_GEO_IDS[id])
    ?? rows.find((row) => normalizeTerritoryName(row.name) === target);
}

function SectionTitle({ eyebrow, title, question }: { eyebrow: string; title: string; question: string }) {
  return <div className="max-w-3xl"><p className="text-[11px] font-semibold uppercase tracking-[.2em] text-[#55D7C6]">{eyebrow}</p><h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#F4F2ED] sm:text-3xl">{title}</h2><p className={`mt-2 text-sm ${muted}`}>{question}</p></div>;
}

function LinkButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm font-medium text-[#D8E5EF] transition hover:border-[#55D7C6]/60 hover:bg-white/5">{children}<ArrowUpRight size={15} /></button>;
}

function ComparisonTable({ title, subtitle, headers, rows, minWidth = 620 }: { title: string; subtitle: string; headers: string[]; rows: Array<{ key: string; cells: React.ReactNode[] }>; minWidth?: number }) {
  return <article className={`${panel} overflow-hidden`}>
    <div className="border-b border-white/10 px-5 py-4"><h3 className="font-semibold">{title}</h3><p className={`mt-1 text-xs ${muted}`}>{subtitle}</p></div>
    <div className="overflow-x-auto"><table className="w-full text-left text-xs" style={{ minWidth }}><thead className="bg-white/[.025] text-[9px] uppercase tracking-[.1em] text-[#8292A3]"><tr>{headers.map((header,index)=><th key={`${header}-${index}`} className={`whitespace-nowrap px-3 py-3 font-medium ${index?'text-right':''}`}>{header}</th>)}</tr></thead><tbody>{rows.map((row)=><tr key={row.key} className="border-t border-white/[.06] hover:bg-white/[.025]">{row.cells.map((cell,index)=><td key={`${row.key}-${index}`} className={`whitespace-nowrap px-3 py-3 tabular-nums ${index?'text-right':''}`}>{cell}</td>)}</tr>)}</tbody></table></div>
  </article>;
}

export function TerritorialSynthesisView({ onOpenMap, onOpenEconomy, onOpenCostOfLiving }: Props) {
  const [selected, setSelected] = useState<ProvinceId>('fahs-anjra');
  const { data: economy } = useEconomyPageData();
  const { data: growth } = useTerritorialResults<GrowthResponse>(growthUrl('province', '2030'));
  const { data: water } = useTerritorialResults<WaterResponse>('/api/water-agriculture/latest?geo_id=ma:01');

  const rows = useMemo(() => PROVINCES.map((province) => {
    const profile = PROVINCE_SERVICES_DATA[province.id];
    const pop14 = profile.population.rgph2014;
    const pop24 = profile.population.rgph2024;
    return { province, profile, growthPct: ((pop24 / pop14) - 1) * 100 };
  }), []);
  const selectedRow = rows.find((row) => row.province.id === selected) ?? rows[0];
  const populationTotal = rows.reduce((sum, row) => sum + row.profile.population.rgph2024, 0);
  const highestPopulation = Math.max(...rows.map((row) => row.profile.population.rgph2024));

  const apiData = economy as unknown as Record<string, unknown> | null;
  const diag = apiData?.industryPortDiagnostics as {
    regional?: { permanentJobs?: number; industrialJobs?: number; industrialEstablishments?: number; topTwoProvincesIndustrySharePct?: number };
    provinces?: Array<{ province: string; permanentJobs: number; regionalPermanentJobsSharePct: number; industrialJobs: number; regionalIndustrialJobsSharePct: number; industrialEstablishments: number; industryLq?: number; jobsPerIndustrialEstablishment?: number; sectorDiversityEntropy?: number }>;
    ports?: { anp?: { period: string; tonnes: number; yoyPct: number; status: string }; portWatchCoverage?: { months: number; firstMonth: string; latestDate: string; lastCompleteMonth: string }; portWatchMonthly?: Array<{ month: string; calls: number; tonnes: number; partial: boolean }> };
  } | undefined;
  const results = apiData?.economyResults as {
    officialKpis?: {
      gdp_year?: number; gdp_nominal_mdh?: number; gdp_real_growth_pct?: number;
      unemployment_pct?: number; unemployment_period?: string;
      ipc_cities?: Record<string, { value: number; monthly_pct: number; date: string }>;
      port?: { value: number; yoy_pct: number; period: string };
    };
    fuelCpi?: { latestMonth?: string; source?: string; cities?: Array<{ city?: string; series?: Array<{ month?: string; value?: number }> }> };
    spatial?: { date?: string; metric?: string; unit?: string; provinces?: Array<{ province: string; radiance: number; relativeIndex: number; qa0CoveragePct: number }> };
  } | undefined;
  const employeeData = apiData?.employeeFlows as {
    originByProvince?: Array<{ province: string; employedResidents: number; modeSharesPct: Record<string, number> }>;
    industrialSites?: Array<{ id: string; name: string; type: string; province: string; stat?: string; substat?: string; coordinateNote?: string }>;
    observed?: { cnerRoadSections?: number; cnerTmjaMean?: number; cnerTmjaMax?: number; roadAccidents2024?: number; roadDeaths2024?: number; osmFuelStations?: number; modeledCarLitresDay?: number; portTonnesS1?: number; portGrowthPct?: number; portWatchLatest?: { date: string; calls: number; tonnes: number } };
  } | undefined;
  const mobility = apiData?.mobilityCostIndex as {
    provinces?: Array<{ province: string; estimatedPrivateCarCommuters: number; estimatedFuelLitresPerWorkday: number; estimatedDailyCostDhRange: [number, number]; priceProxy?: string }>;
    method?: { sourceModeShare?: string; employmentUniverse?: string; distance?: string; fuelUse?: string; price?: string };
  } | undefined;
  const costData = apiData?.costOfLivingData as {
    CEREAL_PROVINCES?: CerealProvinceModel[];
    CEREAL_CAMPAIGN_INFO?: { campaignLabel: string; regionEstimatedQxHa: number; regionAverageQxHa: number; correlation: number; errorReductionPct: number };
    WATER_ZONES?: WaterZoneData[];
    ANAPEC_JOB_SNAPSHOT?: { dateLabel: string; ttaOffers: number; moroccoTotalOffers: number; regions: Array<{ regionName: string; isTta?: boolean; offersCount: number; activePopulation: number }> };
    MRE_FX_REFERENCE?: { rateEurMad: number; fxDateLabel: string; ipcDateLabel: string; cities: Record<string, { name: string; ipcGeneral: number }> };
    PROCUREMENT_PROVINCES?: ProcurementProvinceStat[];
    PROCUREMENT_SUMMARY?: { dateLabel: string; totalTenders: number; totalAmountBdh: number; travauxSharePct: number; avgDhPerCapita: number };
    BANKING_ZONES_JUNE_2026?: Array<{ id: string; name: string; depositsBDh: number; creditsBDh: number; ratio2014: number }>;
    BANKING_REGION_SUMMARY?: { dateLabel: string; totalDepositsBDh: number; totalCreditsBDh: number; moroccoExCasaRabatRatio: number; depositsPerCapitaDh: number };
  } | undefined;
  const economicForecasts = apiData?.economyForecasts as {
    cities?: Array<{ city: string; last_observation: { date: string; value: number; source?: string }; forecast_model: string; forecast: Array<{ date: string; value: number; lo80?: number; hi80?: number }> }>;
  } | undefined;
  const latestRain = water?.values?.find((item) => item.kpi_id === 'CLI_RAIN_ANOMALY_PCT') ?? water?.values?.[0];
  const growthRows = growth?.outlook ?? [];
  const cerealRows = costData?.CEREAL_PROVINCES ?? [];
  const cerealInfo = costData?.CEREAL_CAMPAIGN_INFO;
  const cerealComparisons = cerealRows.map((item) => ({ item, ...computeCerealYield(item) }));
  const mostRainStressed = [...cerealComparisons].sort((a, b) => a.rainDeviationPct - b.rainDeviationPct)[0];
  const leastRainStressed = [...cerealComparisons].sort((a, b) => b.rainDeviationPct - a.rainDeviationPct)[0];
  const waterZones = costData?.WATER_ZONES ?? [];
  const waterComparisons = waterZones.map((zone) => ({ zone, ...computeWaterReserveDays(zone) }));
  const growthTotals = growthRows.reduce((total, row) => ({
    urban: total.urban + (row.new_urban_ha ?? 0),
    green: total.green + (row.green_at_risk_ha ?? 0),
    cropland: total.cropland + (row.cropland_at_risk_ha ?? 0),
  }), { urban: 0, green: 0, cropland: 0 });
  const topUrbanGrowth = [...growthRows].sort((a, b) => (b.new_urban_ha ?? 0) - (a.new_urban_ha ?? 0))[0];
  const industryRows = diag?.provinces ?? [];
  const spatialRows = results?.spatial?.provinces ?? [];
  const mappedSites = employeeData?.industrialSites ?? [];
  const lastCompletePortMonth = diag?.ports?.portWatchMonthly?.filter((row) => !row.partial).slice(-1)[0];
  const officialKpis = results?.officialKpis;
  const anapec = costData?.ANAPEC_JOB_SNAPSHOT;
  const anapecTta = anapec?.regions.find((row) => row.isTta);
  const purchasingPowerRows = Object.values(costData?.MRE_FX_REFERENCE?.cities ?? {}).map((city) => ({
    city,
    realDh: ((100 * (costData?.MRE_FX_REFERENCE?.rateEurMad ?? 0)) / city.ipcGeneral) * 100,
  }));
  const procurementRows = costData?.PROCUREMENT_PROVINCES ?? [];
  const procurementSummary = costData?.PROCUREMENT_SUMMARY;
  const bankingRows = costData?.BANKING_ZONES_JUNE_2026 ?? [];
  const bankingSummary = costData?.BANKING_REGION_SUMMARY;
  const cityName = (key: string) => {
    const normalized = normalizeTerritoryName(key);
    if (normalized === 'tanger') return 'Tanger';
    if (normalized === 'tetouan') return 'Tétouan';
    if (normalized === 'alhoceima') return 'Al Hoceïma';
    return key;
  };
  const cityPriceRows = Object.entries(officialKpis?.ipc_cities ?? {}).map(([key, observed]) => {
    const forecastCity = economicForecasts?.cities?.find((city) => normalizeTerritoryName(city.city) === normalizeTerritoryName(key));
    const nextForecast = forecastCity?.forecast?.[0];
    const fuelCity = results?.fuelCpi?.cities?.find((city) => normalizeTerritoryName(city.city ?? '') === normalizeTerritoryName(key));
    const fuelLast = fuelCity?.series?.filter((point) => typeof point.value === 'number').slice(-1)[0];
    return { key, name: cityName(key), observed, nextForecast, fuelLast };
  });
  const mobilityRows = mobility?.provinces ?? [];
  const procurementStats = procurementRows.map((row) => ({ row, ...computePublicProcurementStats(row) })).sort((a, b) => b.dhPerCapita - a.dhPerCapita);



  return (
    <main className="min-h-screen bg-[#0A1016] text-[#F2F0EA]">
      <div className="mx-auto max-w-[1480px] space-y-20 px-4 pb-20 pt-7 sm:px-8 lg:px-10">
        <section className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[radial-gradient(ellipse_at_80%_0%,rgba(19,119,120,.22),transparent_38%),linear-gradient(135deg,#111D28,#0B1219_70%)] p-6 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-4xl">
              <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#55D7C6]">TerraPulse · Synthèse territoriale</p>
              <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">Quels territoires bénéficient des progrès du Maroc, et où les écarts persistent&nbsp;?</h1>
              <p className="mt-3 max-w-3xl text-base leading-relaxed text-[#B6C3D0]">Comparaison immédiate des huit provinces : poids démographique, évolution recensée et accessibilité estimée aux services.</p>
            </div>
            <div className="flex flex-wrap gap-2"><LinkButton onClick={() => onOpenMap('population')}>Carte population</LinkButton><LinkButton onClick={onOpenEconomy}>Données économiques</LinkButton></div>
          </div>
          <div className="mt-7 overflow-hidden rounded-2xl border border-white/10 bg-[#0A1118]/85">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div><h2 className="text-lg font-semibold">Comparaison provinciale · un seul regard</h2><p className="mt-1 text-xs text-[#9BAABD]">Population et urbanisation : HCP/RGPH 2024 · évolution calculée entre les RGPH 2014 et 2024 · accès : médianes modélisées</p></div>
              <div className="text-right"><p className="text-xs text-[#9BAABD]">Population régionale · somme des provinces</p><p className="text-xl font-semibold tabular-nums text-[#55D7C6]">{formatNumberFr(populationTotal, 0)} <span className="text-xs font-normal text-[#9BAABD]">hab. · {rows.length} provinces</span></p></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="bg-white/[.025] text-[10px] uppercase tracking-[.12em] text-[#8596A7]"><tr>
                  <th className="px-5 py-3 font-medium">Province</th><th className="px-3 py-3 font-medium">Population RGPH 2024</th><th className="px-3 py-3 text-right font-medium">Part régionale</th><th className="px-3 py-3 text-right font-medium">Évolution 2014–24</th><th className="px-3 py-3 text-right font-medium">Part urbaine</th><th className="px-3 py-3 text-right font-medium">Santé primaire</th><th className="px-3 py-3 text-right font-medium">École à pied</th>
                </tr></thead>
                <tbody>{[...rows].sort((a, b) => b.profile.population.rgph2024 - a.profile.population.rgph2024).map(({ province, profile, growthPct }) => {
                  const share = profile.population.rgph2024 / populationTotal * 100;
                  return <tr key={province.id} className="border-t border-white/[.06] transition hover:bg-white/[.025]">
                    <th scope="row" className="whitespace-nowrap px-5 py-3.5 font-semibold text-[#EAF0F3]">{province.name}</th>
                    <td className="px-3 py-3.5"><div className="flex items-center gap-3"><span className="w-[88px] tabular-nums">{formatIntegerFr(profile.population.rgph2024)}</span><span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-[#55D7C6]" style={{ width: `${profile.population.rgph2024 / highestPopulation * 100}%` }} /></span></div></td>
                    <td className="px-3 py-3.5 text-right tabular-nums">{formatNumberFr(share, 1)}%</td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-amber-200">+{formatNumberFr(growthPct, 1)}%</td>
                    <td className="px-3 py-3.5 text-right tabular-nums">{formatNumberFr(profile.population.urbanShare2024Pct, 1)}%</td>
                    <td className="px-3 py-3.5 text-right tabular-nums">{profile.sante.medianTravelPrimaryMin} min</td>
                    <td className="px-3 py-3.5 text-right tabular-nums">{profile.education.medianWalkAccessMin} min</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 px-5 py-3 text-[11px] text-[#91A1B1]"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#55D7C6]"/>Population observée · RGPH 2024</span><span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-200"/>Variation calculée · deux recensements</span><span>Temps d’accès : estimation du modèle territorial</span></div>
          </div>
        </section>

        <section id="population" className="scroll-mt-8 space-y-6">
          <SectionTitle eyebrow="01 · Population & urbanisation" title="La croissance démographique est-elle répartie de façon homogène ?" question="Population recensée en 2014 et 2024; le taux de croissance est calculé à partir des deux recensements." />
          <div className="grid gap-5 xl:grid-cols-[1.55fr_.75fr]">
            <div className={`${panel} p-5 sm:p-7`}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Population provinciale · RGPH</h3><p className={`mt-1 text-xs ${muted}`}>Barre = habitants recensés en 2024 · variation = 2014–2024</p></div><span className="rounded-full border border-white/10 px-3 py-1 text-xs text-[#B7C5D0]">Source HCP · 2014 / 2024</span></div>
              <div className="space-y-3">
                {[...rows].sort((a, b) => b.profile.population.rgph2024 - a.profile.population.rgph2024).map(({ province, profile, growthPct }) => (
                  <button key={province.id} type="button" onClick={() => setSelected(province.id)} className={`grid w-full grid-cols-[minmax(105px,155px)_1fr_auto] items-center gap-3 rounded-xl px-3 py-3 text-left transition ${selected === province.id ? 'bg-[#55D7C6]/10 ring-1 ring-[#55D7C6]/35' : 'hover:bg-white/[.04]'}`}>
                    <span className="truncate text-sm font-medium">{province.name}</span>
                    <span className="relative h-2.5 overflow-hidden rounded-full bg-white/10"><span className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#127B7B] to-[#55D7C6]" style={{ width: `${Math.max(4, profile.population.rgph2024 / highestPopulation * 100)}%` }} /></span>
                    <span className="w-[128px] text-right text-xs tabular-nums text-[#C8D3DD]">{formatIntegerFr(profile.population.rgph2024)} <span className={growthPct >= 20 ? 'text-amber-300' : 'text-[#8FA0B1]'}>· +{formatNumberFr(growthPct, 1)}%</span></span>
                  </button>
                ))}
              </div>
            </div>
            <aside className={`${panel} p-5 sm:p-7`}>
              <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-[#55D7C6]">Territoire sélectionné</p><h3 className="mt-2 text-2xl font-semibold">{selectedRow.province.name}</h3></div><MapPinned className="text-[#55D7C6]" /></div>
              <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-white/[.04] p-3"><p className={`text-xs ${muted}`}>RGPH 2014</p><p className="mt-1 font-semibold tabular-nums">{formatIntegerFr(selectedRow.profile.population.rgph2014)}</p></div><div className="rounded-xl bg-white/[.04] p-3"><p className={`text-xs ${muted}`}>RGPH 2024</p><p className="mt-1 font-semibold tabular-nums">{formatIntegerFr(selectedRow.profile.population.rgph2024)}</p></div></div>
              <div className="mt-3 rounded-xl bg-white/[.04] p-3"><div className="flex justify-between text-sm"><span className={muted}>Part urbaine (2024)</span><strong>{formatNumberFr(selectedRow.profile.population.urbanShare2024Pct, 1)}%</strong></div><div className="mt-2 h-1.5 rounded-full bg-white/10"><div className="h-1.5 rounded-full bg-[#55D7C6]" style={{ width: `${selectedRow.profile.population.urbanShare2024Pct}%` }} /></div></div>
              <p className="mt-4 text-sm leading-relaxed text-[#AFBDCA]">Entre les deux recensements, la population de {selectedRow.province.name} a évolué de <strong className="text-white">{formatNumberFr(selectedRow.growthPct, 1)}%</strong>. La part urbaine aide à contextualiser les besoins en logement et services.</p>
              <div className="mt-5 flex flex-wrap gap-2"><LinkButton onClick={() => onOpenMap('population')}>Carte population</LinkButton></div>
            </aside>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <article className={`${panel} p-4 sm:p-5`}>
              <div className="flex items-start gap-3"><Users className="mt-0.5 shrink-0 text-[#55D7C6]"/><div><p className="text-xs uppercase tracking-wider text-[#8FA0B1]">Estimation spatiale · WorldPop</p><h3 className="font-semibold">Population estimée 2025</h3></div></div>
              <p className="mt-2 text-xs leading-relaxed text-[#9BAABD]">Comparaison avec le RGPH 2024. L’écart est indicatif : les millésimes et méthodes diffèrent.</p>
              <div className="mt-4 grid grid-cols-[minmax(86px,1fr)_64px_64px_54px] gap-x-2 border-b border-white/10 pb-2 text-[9px] uppercase tracking-wide text-[#8292A3]"><span>Province</span><span className="text-right">RGPH 24</span><span className="text-right">WP 25</span><span className="text-right">Écart</span></div>
              <div className="mt-1 space-y-1">{[...rows].sort((a,b)=>b.profile.population.rgph2024-a.profile.population.rgph2024).map(({province,profile})=>{const gap=(profile.population.worldPop2025/profile.population.rgph2024-1)*100;return <div key={province.id} className="grid grid-cols-[minmax(86px,1fr)_64px_64px_54px] gap-x-2 rounded px-1 py-1.5 text-[11px] hover:bg-white/[.03]"><span className="truncate text-[#C4CFD9]">{province.name}</span><span className="text-right tabular-nums text-[#AAB8C5]">{formatIntegerFr(profile.population.rgph2024)}</span><span className="text-right tabular-nums">{formatIntegerFr(profile.population.worldPop2025)}</span><span className={`text-right tabular-nums ${gap>=0?'text-amber-200':'text-sky-200'}`}>{gap>=0?'+':''}{formatNumberFr(gap,1)}%</span></div>})}</div>
              <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-[#8292A3]">Maille utilisée : province, agrégat d’une grille WorldPop de 1 km. Base HCP : RGPH 2024.</p>
              <button onClick={() => onOpenMap('population')} className="mt-3 text-xs font-medium text-[#55D7C6]">Ouvrir la carte WorldPop <ArrowRight className="ml-1 inline" size={13}/></button>
            </article>
            <article className={`${panel} p-4 sm:p-5`}>
              <div className="flex items-start gap-3"><Building2 className="mt-0.5 shrink-0 text-amber-300"/><div><p className="text-xs uppercase tracking-wider text-[#8FA0B1]">Historique spatial · GHSL + Overture</p><h3 className="font-semibold">Surface bâtie et empreintes</h3></div></div>
              <p className="mt-2 text-xs leading-relaxed text-[#9BAABD]">GHSL : évolution spatiale 2015–2025. Overture : nombre d’empreintes cartographiées.</p>
              <div className="mt-4 grid grid-cols-[minmax(95px,1fr)_70px_80px] gap-x-2 border-b border-white/10 pb-2 text-[9px] uppercase tracking-wide text-[#8292A3]"><span>Province</span><span className="text-right">GHSL 15–25</span><span className="text-right">Empreintes</span></div>
              <div className="mt-1 space-y-1">{[...rows].sort((a,b)=>b.profile.batiments.ghslBuiltGrowth2015_2025Pct-a.profile.batiments.ghslBuiltGrowth2015_2025Pct).map(({province,profile})=><div key={province.id} className="grid grid-cols-[minmax(95px,1fr)_70px_80px] gap-x-2 rounded px-1 py-1.5 text-[11px] hover:bg-white/[.03]"><span className="truncate text-[#C4CFD9]">{province.name}</span><span className="text-right tabular-nums text-amber-200">+{formatNumberFr(profile.batiments.ghslBuiltGrowth2015_2025Pct,1)}%</span><span className="text-right tabular-nums">{formatIntegerFr(profile.batiments.overtureBuildings)}</span></div>)}</div>
              <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-[#8292A3]">Unité GHSL : variation relative de surface/volume bâti selon l’indicateur du jeu.</p>
              <button onClick={() => onOpenMap('batiments')} className="mt-3 text-xs font-medium text-[#55D7C6]">Carte du bâti et de l’expansion <ArrowRight className="ml-1 inline" size={13}/></button>
            </article>
            <article className={`${panel} p-4 sm:p-5`}>
              <div className="flex items-start gap-3"><Building2 className="mt-0.5 shrink-0 text-sky-300"/><div><p className="text-xs uppercase tracking-wider text-[#8FA0B1]">Simulation territoriale · horizon 2030</p><h3 className="font-semibold">Expansion urbaine et terres exposées</h3></div></div>
              <p className="mt-2 text-xs leading-relaxed text-[#9BAABD]">Scénario tendanciel du modèle de croissance, maille provinciale. Ce n’est ni une observation future ni une autorisation d’urbaniser.</p>
              <div className="mt-4 grid grid-cols-[minmax(80px,1fr)_46px_48px_48px] gap-x-1 border-b border-white/10 pb-2 text-[8px] uppercase tracking-wide text-[#8292A3]"><span>Province</span><span className="text-right">Urbain ha</span><span className="text-right">Vert ha</span><span className="text-right">Cult. ha</span></div>
              <div className="mt-1 space-y-1">{[...rows].sort((a,b)=>b.profile.population.rgph2024-a.profile.population.rgph2024).map(({province})=>{const s=scenarioForProvince(growthRows,province.id,province.name);return <div key={province.id} className="grid grid-cols-[minmax(80px,1fr)_46px_48px_48px] gap-x-1 rounded px-1 py-1.5 text-[10px] hover:bg-white/[.03]"><span className="truncate text-[#C4CFD9]">{province.name}</span><span className="text-right tabular-nums">{s?.new_urban_ha==null?'—':formatNumberFr(s.new_urban_ha,0)}</span><span className="text-right tabular-nums text-emerald-200">{s?.green_at_risk_ha==null?'—':formatNumberFr(s.green_at_risk_ha,0)}</span><span className="text-right tabular-nums text-amber-200">{s?.cropland_at_risk_ha==null?'—':formatNumberFr(s.cropland_at_risk_ha,0)}</span></div>})}</div>
              <p className="mt-3 border-t border-white/10 pt-3 text-[10px] leading-relaxed text-[#8292A3]">{growth ? `Source : ${growth.source} · méthode ${growth.method_version}.` : null} Surfaces en hectares.</p>
              <button onClick={() => onOpenMap('batiments')} className="mt-3 text-xs font-medium text-[#55D7C6]">Voir le scénario sur la carte <ArrowRight className="ml-1 inline" size={13}/></button>
            </article>
          </div>
        </section>

        <section id="services" className="scroll-mt-8 space-y-6">
          <SectionTitle eyebrow="02 · Santé & éducation" title="La proximité des services suit-elle la population ?" question="Comparaison directe des équipements cartographiés, de leur répartition public/privé et des temps d’accès modélisés." />
          <div className="grid gap-5 xl:grid-cols-2">
            <ComparisonTable title="Santé · offre et accessibilité par province" subtitle="Structures répertoriées : inventaire des équipements · temps et couverture : estimation réseau." headers={['Province','Structures','Hôpitaux','Soins primaires','Hôpital','Couverture estimée']} rows={rows.map(({province,profile})=>({key:province.id,cells:[province.name,formatIntegerFr(profile.sante.registryFacilitiesCount),formatIntegerFr(profile.sante.hospitalsCount),<>{profile.sante.medianTravelPrimaryMin} min</>,<>{profile.sante.medianTravelHospitalMin} min</>,`${formatNumberFr(profile.sante.catchmentCoveragePct,1)}%`]}))} minWidth={650}/>
            <ComparisonTable title="Éducation · établissements et niveaux" subtitle="Répertoire des établissements et temps de marche calculés sur le réseau." headers={['Province','Fiches','Public','Privé','Primaire','Collège','Lycée','Marche médiane']} rows={rows.map(({province,profile})=>({key:province.id,cells:[province.name,formatIntegerFr(profile.education.totalRosterCount),formatIntegerFr(profile.education.publicCount),formatIntegerFr(profile.education.privateCount),formatIntegerFr(profile.education.byLevel.primaire),formatIntegerFr(profile.education.byLevel.college),formatIntegerFr(profile.education.byLevel.lycee),`${profile.education.medianWalkAccessMin} min`]}))} minWidth={820}/>
          </div>
          <ComparisonTable title="Eau domestique et assainissement · indicateurs de ménages" subtitle="Taux d’accès par province (RGPH/profil territorial) et effectif des ménages." headers={['Province','Ménages 2024','Accès eau réseau','Accès assainissement','Population >30 min*']} rows={rows.map(({province,profile})=>({key:province.id,cells:[province.name,formatIntegerFr(profile.population.households2024),`${formatNumberFr(profile.population.pipedWaterAccessPct,1)}%`,`${formatNumberFr(profile.population.sanitationAccessPct,1)}%`,`${formatNumberFr(profile.population.beyond30MinServicePct,1)}%`]}))} minWidth={690}/>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[.04] p-4 text-xs leading-relaxed text-[#B9C5CF]"><span>*Population hors seuil d’accès au service selon le proxy territorial disponible. Les temps médians ne mesurent ni qualité, ni capacité, ni fréquentation.</span><div className="flex gap-2"><LinkButton onClick={() => onOpenMap('sante')}>Carte santé</LinkButton><LinkButton onClick={() => onOpenMap('education')}>Carte écoles</LinkButton></div></div>
        </section>

        <section id="resources" className="scroll-mt-8 space-y-6">
          <SectionTitle eyebrow="03 ? Ressources & risques" title="Où la pression sur l’eau et les terres mérite-t-elle une vigilance ?" question="Comparer les signaux hydriques, les cultures et l’extension urbaine directement ? l?échelle disponible." />
          <div className="grid gap-5 md:grid-cols-3">
            <article className={panel + ' p-5'}>
              <Droplets className="text-sky-300"/>
              <p className="mt-4 text-xs text-[#8292A3]">Pluie ? signal régional TTA</p>
              <h3 className="mt-1 text-lg font-semibold">{latestRain?.label_fr ?? 'Anomalie de pluie à la normale'}</h3>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-sky-200">{latestRain?.value != null ? formatNumberFr(latestRain?.value, 1) + ' ' + (latestRain?.unit ?? '%') : '—'}</p>
              <p className="mt-2 text-xs text-[#8292A3]">{latestRain?.period_end ?? ''}{latestRain?.source ? ' · ' + latestRain?.source : ''}</p>
              <p className="mt-3 text-sm leading-relaxed text-[#AEBBC8]">Valeur agrégée pour la région : elle signale un déficit ou un excédent de pluie.</p>
            </article>
            <article className={panel + ' p-5'}>
              <p className="text-xs text-[#8292A3]">Campagne céréalière · CHIRPS · HCP</p>
              <h3 className="mt-1 text-lg font-semibold">Le déficit varie selon les provinces</h3>
              {mostRainStressed ? <div className="mt-4 space-y-3">
                <div className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-[#9BAABD]">D’ficit de pluie le plus marqué</p><p className="mt-1 font-semibold">{mostRainStressed.item.provinceName} ? {formatNumberFr(mostRainStressed.rainDeviationPct, 1)} %</p><p className="text-xs text-[#9BAABD]">{formatNumberFr(mostRainStressed.item.rainNovMarMm, 1)} mm contre {formatNumberFr(mostRainStressed.item.rainHistoricalMeanMm, 1)} mm de référence</p></div>
                <div className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-[#9BAABD]">D’ficit le moins marqué</p><p className="mt-1 font-semibold">{leastRainStressed.item.provinceName} ? {formatNumberFr(leastRainStressed.rainDeviationPct ?? 0, 1)} %</p><p className="text-xs text-[#9BAABD]">Rendement modélisé : {formatNumberFr(leastRainStressed.estimatedYield ?? 0, 1)} qx/ha</p></div>
              </div> : null}
            </article>
            <article className={panel + ' p-5'}>
              <Building2 className="text-amber-300"/>
              <p className="mt-4 text-xs text-[#8292A3]">Expansion urbaine ? scénario 2030</p>
              <h3 className="mt-1 text-lg font-semibold">Surfaces nouvelles et terres exposées</h3>
              {growthRows.length ? <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-lg bg-white/[.04] p-2"><p className="text-[10px] text-[#9BAABD]">Urbain</p><p className="mt-1 font-semibold tabular-nums">{formatNumberFr(growthTotals.urban, 0)} ha</p></div>
                <div className="rounded-lg bg-white/[.04] p-2"><p className="text-[10px] text-[#9BAABD]">Vert exposé</p><p className="mt-1 font-semibold tabular-nums">{formatNumberFr(growthTotals.green, 0)} ha</p></div>
                <div className="rounded-lg bg-white/[.04] p-2"><p className="text-[10px] text-[#9BAABD]">Cultures</p><p className="mt-1 font-semibold tabular-nums">{formatNumberFr(growthTotals.cropland, 0)} ha</p></div>
              </div> : <p className="mt-3 text-sm text-[#AEBBC8]"></p>}
              <p className="mt-3 text-xs text-[#9BAABD]">{topUrbanGrowth ? 'Plus forte extension simulée : ' + topUrbanGrowth.name + ' · ' + formatNumberFr(topUrbanGrowth.new_urban_ha ?? 0, 0) + ' ha.' : ''}</p>
            </article>
          </div>

          {waterComparisons.length > 0 && <ComparisonTable title="Réserve théorique d’eau potable par zone d’alimentation" subtitle="Réserve des barrages divisée par le besoin quotidien estimé · 23 novembre 2026." headers={['Zone alimentée','Réserve (Mm³)','Besoin estimé (m³/j)','Jours théoriques','Mois approx.']} rows={waterComparisons.map(({zone, dailyNeedM3, days, monthsApprox}) => ({key: zone.id, cells: [zone.name, formatNumberFr(zone.reserveMm3, 2), formatIntegerFr(dailyNeedM3), formatIntegerFr(days), formatNumberFr(monthsApprox, 1)]}))} minWidth={880}/>}
          {cerealComparisons.length > 0 ? <>
            <ComparisonTable title="Céréales · comparaison climatique et rendement estimé" subtitle={(cerealInfo?.campaignLabel ?? 'Campagne indiquée dans les données') + ' ? pluie CHIRPS novembre–mars comparée à la référence; rendement calcul? par le modèle pluie ? rendement HCP.'} headers={['Province','Pluie CHIRPS (mm)','Réf?rence (mm)','Anomalie','Rendement de base','Rendement estimé','Variation estimée']} rows={cerealComparisons.map(({item, rainDeviationPct, estimatedYield, yieldDeviationPct}) => ({key: item.provinceId, cells: [item.provinceName, formatNumberFr(item.rainNovMarMm, 1), formatNumberFr(item.rainHistoricalMeanMm, 1), <span className={rainDeviationPct < 0 ? 'text-amber-200' : 'text-[#55D7C6]'}>{rainDeviationPct > 0 ? '+' : ''}{formatNumberFr(rainDeviationPct, 1)}%</span>, formatNumberFr(item.avgYieldQxHa, 1) + ' qx/ha', formatNumberFr(estimatedYield, 1) + ' qx/ha', <span className={yieldDeviationPct < 0 ? 'text-amber-200' : 'text-[#55D7C6]'}>{yieldDeviationPct > 0 ? '+' : ''}{formatNumberFr(yieldDeviationPct, 1)}%</span>]}))} minWidth={900}/>
          </> : null}
        </section>

        <section id="economy" className="scroll-mt-8 space-y-8">
          <SectionTitle eyebrow="04 ? économie et investissement" title="Où se concentrent l’activité, les emplois et les investissements ?" question="Trois lectures comparables : économie productive et ports, prix et emploi, puis marchés publics et financement. Chaque chiffre garde son territoire, sa date et son statut." />

          <section id="synthesis-economy-activity" className="space-y-4">
            <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#55D7C6]">01 ? économie productive</p><h3 className="mt-1 text-xl font-semibold">Quels territoires concentrent les pôles et les emplois ?</h3><p className="mt-1 text-sm text-[#9BAABD]">CEE HCP 2023–2024 par province, comparé au proxy lumineux Black Marble le plus récent.</p></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Emplois permanents CEE · TTA</p><p className="mt-1 text-2xl font-semibold tabular-nums">{diag?.regional?.permanentJobs == null ? '—' : formatIntegerFr(diag?.regional?.permanentJobs)}</p><p className="text-xs text-[#8292A3]">Champ des Établissements recensés</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Emplois industriels CEE · TTA</p><p className="mt-1 text-2xl font-semibold tabular-nums text-amber-200">{diag?.regional?.industrialJobs == null ? '—' : formatIntegerFr(diag?.regional?.industrialJobs)}</p><p className="text-xs text-[#8292A3]">{diag?.regional?.industrialEstablishments == null ? '—' : formatIntegerFr(diag?.regional?.industrialEstablishments)} Établissements industriels</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Concentration industrielle</p><p className="mt-1 text-2xl font-semibold tabular-nums">{diag?.regional?.topTwoProvincesIndustrySharePct != null ? formatNumberFr(diag?.regional?.topTwoProvincesIndustrySharePct, 1) + ' %' : '—'}</p><p className="text-xs text-[#8292A3]">Part cumulée des deux premières provinces</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Tanger Med · ANP S1 2026</p><p className="mt-1 text-2xl font-semibold tabular-nums">{results?.officialKpis?.port ? formatNumberFr(results?.officialKpis?.port.value / 1e6, 1) + ' Mt' : '—'}</p><p className="text-xs text-[#8292A3]">{results?.officialKpis?.port ? (results?.officialKpis?.port.yoy_pct > 0 ? '+' : '') + formatNumberFr(results?.officialKpis?.port.yoy_pct, 1) + ' % sur un an' : 'Périmètre portuaire'}</p></div>
            </div>
            <ComparisonTable title="Emploi, spécialisation et lumière nocturne · comparaison des huit provinces" subtitle={'CEE : emplois permanents officiels HCP ? LQ = poids de l’industrie provinciale / poids régional ? Black Marble : radiance moyenne des pixels QA0 au ' + (results?.spatial?.date ?? 'dernier millésime') + '.'} headers={['Province','Emploi CEE','Emploi industriel','Part industrielle TTA','LQ industrie','Établissements','Radiance Black Marble','Couverture QA0']} rows={[...industryRows].sort((a,b)=>b.industrialJobs-a.industrialJobs).map((row) => {
              const light = spatialRows.find((item) => normalizeTerritoryName(item.province) === normalizeTerritoryName(row.province));
              return {key: row.province, cells: [row.province, formatIntegerFr(row.permanentJobs), formatIntegerFr(row.industrialJobs), formatNumberFr(row.regionalIndustrialJobsSharePct, 1) + ' %', row.industryLq != null ? formatNumberFr(row.industryLq, 2) : '—', formatIntegerFr(row.industrialEstablishments), light ? formatNumberFr(light.radiance, 2) + ' ' + (results?.spatial?.unit ?? '') : '—', light ? formatNumberFr(light.qa0CoveragePct, 0) + ' %' : '—']};
            })} minWidth={1000}/>
            <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
              <article className={panel + ' p-5'}>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#55D7C6]">Sites industriels et portuaires géolocalisés</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {mappedSites.map((site) => <div key={site.id} className="rounded-xl bg-white/[.04] p-3"><p className="font-medium">{site.name}</p><p className="mt-1 text-xs text-[#9BAABD]">{site.province} · {site.type === 'port' ? 'port' : 'zone/parc industriel'}</p><p className="mt-1 text-xs text-[#8292A3]">{site.stat ?? site.substat ?? ''}</p></div>)}
                  {!mappedSites.length && <p className="text-sm text-[#9BAABD]"></p>}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#8292A3]">Repères industriels et portuaires cartographiés. Emplois CEE comptabilisés par province.</p>
              </article>
              <article className={panel + ' p-5'}>
                <div className="flex items-start gap-3"><Ship className="mt-0.5 text-sky-300"/><div><p className="text-xs font-semibold uppercase tracking-wide text-[#55D7C6]">Connectivit? portuaire ? IMF PortWatch / AIS</p><h4 className="mt-1 text-lg font-semibold">Tanger Med ? escales mensuelles estimées</h4></div></div>
                <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-[#9BAABD]">Dernier mois complet</p><p className="mt-1 text-lg font-semibold">{lastCompletePortMonth ? lastCompletePortMonth.month : '—'}</p><p className="text-xs text-[#8292A3]">{lastCompletePortMonth ? formatIntegerFr(lastCompletePortMonth.calls) + ' escales estimées' : ''}</p></div><div className="rounded-xl bg-white/[.04] p-3"><p className="text-xs text-[#9BAABD]">Couverture</p><p className="mt-1 text-lg font-semibold">{diag?.ports?.portWatchCoverage?.months ?? '—'} mois</p><p className="text-xs text-[#8292A3]">Dernière date : {diag?.ports?.portWatchCoverage?.latestDate ?? '—'}</p></div></div>
                <p className="mt-3 text-xs leading-relaxed text-[#8292A3]">Les escales AIS sont estimées. Le tonnage ANP est présent? séparément; aucun des deux n’est une mesure directe de valeur ajoutée locale.</p>
              </article>
            </div>
            <p className="rounded-xl border border-amber-300/15 bg-amber-300/[.04] p-4 text-sm leading-relaxed text-[#C6D1DB]">Lecture territoriale : Tanger-Assilah et Fahs-Anjra concentrent l’essentiel de l’industrie CEE; Fahs-Anjra présente la spécialisation relative la plus forte. La luminosité Black Marble complète la lecture de l’activité.</p>
            <div className="flex flex-wrap gap-2"><LinkButton onClick={onOpenEconomy}>Observatoire économique</LinkButton><LinkButton onClick={() => onOpenMap('industry-port')}>Carte industrie et ports</LinkButton></div>
          </section>

          <section id="synthesis-prices-jobs" className="space-y-4 border-t border-white/10 pt-6">
            <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#55D7C6]">02 ? Prix, emploi et pouvoir d’achat</p><h3 className="mt-1 text-xl font-semibold">Les prix et les perspectives d’emploi évoluent-ils de la même façon ?</h3><p className="mt-1 text-sm text-[#9BAABD]">IPC publié par ville et chômage mesuré à l’échelle régionale par le HCP.</p></div>
            <div className="grid gap-3 md:grid-cols-3">
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Chômage strict · HCP TTA</p><p className="mt-1 text-2xl font-semibold tabular-nums">{officialKpis?.unemployment_pct != null ? formatNumberFr(officialKpis?.unemployment_pct, 1) + ' %' : '—'}</p><p className="text-xs text-[#8292A3]">{officialKpis?.unemployment_period ?? 'Dernière période officielle'} · taux régional</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Offres ANAPEC en ligne · relevé</p><p className="mt-1 text-2xl font-semibold tabular-nums">{anapecTta ? formatIntegerFr(anapecTta.offersCount) : '—'}</p><p className="text-xs text-[#8292A3]">{anapec?.dateLabel ?? ''} ? {anapecTta ? formatNumberFr(anapecTta.offersCount / anapecTta.activePopulation * 1000, 2) + ' offres / 1 000 actifs' : 'TTA'}</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">100 € ? pouvoir d’achat comparé</p><p className="mt-1 text-2xl font-semibold tabular-nums">{purchasingPowerRows.length ? formatNumberFr(Math.min(...purchasingPowerRows.map((row) => row.realDh)), 0) + '—' + formatNumberFr(Math.max(...purchasingPowerRows.map((row) => row.realDh)), 0) + ' DH 2017' : '—'}</p><p className="text-xs text-[#8292A3]">Équivalent réel calcul? pour Tanger, Tétouan, Al Hoceïma</p></div>
            </div>
            <ComparisonTable title="Prix observés et prévision IPC général · comparaison des villes" subtitle="HCP, base 2017=100 · observation la plus récente disponible : octobre 2026 ? prévision à +1 mois et intervalle du modèle à 80 %." headers={['Ville','IPC général observé','Var. mensuelle','Prévision IPC +1 mois','IPC carburants observé']} rows={cityPriceRows.map((row) => ({key: row.key, cells: [row.name, formatNumberFr(row.observed.value, 1) + ' · ' + row.observed.date, (row.observed.monthly_pct > 0 ? '+' : '') + formatNumberFr(row.observed.monthly_pct, 1) + ' %', row.nextForecast ? row.nextForecast.date + ' · ' + formatNumberFr(row.nextForecast.value, 1) + (row.nextForecast.lo80 != null && row.nextForecast.hi80 != null ? ' [' + formatNumberFr(row.nextForecast.lo80, 1) + '—' + formatNumberFr(row.nextForecast.hi80, 1) + ']' : '') : '—', row.fuelLast ? formatNumberFr(row.fuelLast.value ?? 0, 1) + ' · ' + row.fuelLast.month : '—'] }))} minWidth={820}/>
            {mobilityRows.length > 0 && <ComparisonTable title="Coût carburant des trajets domicile–travail ? simulation" subtitle={'Flux gravitaires et part modale RGPH; distance, consommation et prix : ' + [mobility?.method?.distance, mobility?.method?.fuelUse, mobility?.method?.price].filter(Boolean).join(' · ') + '. Pas de ventes locales ni de trajets GPS observés.'} headers={['Province de résidence','Actifs automobilistes modélisés','Litres / jour ouvré','Coût journalier estimé']} rows={mobilityRows.map((row) => ({key: row.province, cells: [row.province, formatIntegerFr(row.estimatedPrivateCarCommuters), formatIntegerFr(row.estimatedFuelLitresPerWorkday) + ' L', formatIntegerFr(row.estimatedDailyCostDhRange[0]) + '—' + formatIntegerFr(row.estimatedDailyCostDhRange[1]) + ' DH']}))} minWidth={700}/>}
            <div className="flex flex-wrap gap-2"><LinkButton onClick={onOpenCostOfLiving}>Indicateurs du coût de la vie</LinkButton><LinkButton onClick={() => onOpenMap('employee-flows')}>Carte des trajets domicile–travail</LinkButton></div>
          </section>

          <section id="synthesis-investment" className="space-y-4 border-t border-white/10 pt-6">
            <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#55D7C6]">03 ? Investissement et marchés publics</p><h3 className="mt-1 text-xl font-semibold">Où les appels d’offres annoncés se concentrent-ils ?</h3><p className="mt-1 text-sm text-[#9BAABD]">La page compare les montants estimés rapportés à la population, puis les crédits et dépôts des zones bancaires couvertes.</p></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Appels d’offres ouverts</p><p className="mt-1 text-2xl font-semibold tabular-nums">{procurementSummary?.totalTenders == null ? '—' : formatIntegerFr(procurementSummary?.totalTenders)}</p><p className="text-xs text-[#8292A3]">{procurementSummary?.dateLabel ?? 'Dernier relevé'}</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Montant estimé · TTA</p><p className="mt-1 text-2xl font-semibold tabular-nums">{procurementSummary ? formatNumberFr(procurementSummary.totalAmountBdh, 2) + ' Md DH' : '—'}</p><p className="text-xs text-[#8292A3]">Appels d’offres mono-provinciaux du relevé</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Part des travaux</p><p className="mt-1 text-2xl font-semibold tabular-nums">{procurementSummary ? formatNumberFr(procurementSummary.travauxSharePct, 0) + ' %' : '—'}</p><p className="text-xs text-[#8292A3]">Répartition par type d’appel d’offres</p></div>
              <div className={panel + ' p-4'}><p className="text-xs text-[#9BAABD]">Crédits / dépôts · TTA</p><p className="mt-1 text-2xl font-semibold tabular-nums">{bankingSummary ? formatNumberFr(bankingSummary.totalCreditsBDh / bankingSummary.totalDepositsBDh * 100, 1) + ' %' : '—'}</p><p className="text-xs text-[#8292A3]">{bankingSummary?.dateLabel ?? 'Zone bancaire'}</p></div>
            </div>
            {procurementStats.length > 0 && <ComparisonTable title="Marchés publics · comparaison provinciale" subtitle="Montant d’appels d’offres ouverts estimés et rapportés à la population · relevé du portail des marchés publics." headers={['Province','Appels d’offres','Montant estimé (MDH)','DH / habitant','Part du plus gros lot']} rows={procurementStats.map(({row, dhPerCapita}) => ({key: row.provinceId, cells: [row.provinceName, formatIntegerFr(row.tendersCount), formatNumberFr(row.estimatedAmountMDh, 1), formatIntegerFr(dhPerCapita) + ' DH', formatNumberFr(row.largestProjectSharePct, 0) + ' %']}))} minWidth={760}/>}
            {bankingRows.length > 0 && <ComparisonTable title="Crédits et dépôts ? zones bancaires disponibles" subtitle="Bank Al-Maghrib · juin 2026 · périmètre des zones bancaires." headers={['Zone','D’p?ts (Md DH)','Crédits (Md DH)','Crédits pour 100 DH d’posés']} rows={bankingRows.map((row) => ({key: row.id, cells: [row.name, formatNumberFr(row.depositsBDh, 1), formatNumberFr(row.creditsBDh, 1), formatNumberFr(row.creditsBDh / row.depositsBDh * 100, 1) + ' DH']}))} minWidth={650}/>}
            <div className="flex flex-wrap gap-2"><LinkButton onClick={onOpenCostOfLiving}>Marchés publics et financement bancaire</LinkButton></div>
          </section>
        </section>

        <section id="territories" className="scroll-mt-8 space-y-6">
          <SectionTitle eyebrow="05 · Diagnostic comparé" title="Un même territoire, plusieurs dimensions de développement" question="Bilan des huit provinces. Les écarts de population, d’accès aux services et d’activité se lisent côte à côte." />
          <div className="grid gap-4 lg:grid-cols-3">
            {[
              { label: 'Croissance démographique', ranked: [...rows].sort((a, b) => b.growthPct - a.growthPct), value: (row: typeof rows[number]) => formatNumberFr(row.growthPct, 1) + ' %', period: 'Variation RGPH 2014–2024' },
              { label: 'Accès aux soins primaires', ranked: [...rows].sort((a, b) => a.profile.sante.medianTravelPrimaryMin - b.profile.sante.medianTravelPrimaryMin), value: (row: typeof rows[number]) => row.profile.sante.medianTravelPrimaryMin + ' min', period: 'Temps médians estimés' },
              { label: 'Accès à l’eau du réseau', ranked: [...rows].sort((a, b) => b.profile.population.pipedWaterAccessPct - a.profile.population.pipedWaterAccessPct), value: (row: typeof rows[number]) => formatNumberFr(row.profile.population.pipedWaterAccessPct, 1) + ' %', period: 'Part des ménages · profil territorial' },
            ].map(({ label, ranked, value, period }) => (
              <article key={label} className={panel + ' p-5'}>
                <h3 className="font-semibold">{label}</h3>
                <p className="mt-1 text-xs text-[#9BAABD]">{period}</p>
                {[ranked[0], ranked[ranked.length - 1]].map((row) => (
                  <div key={row.province.id} className="mt-3 flex justify-between gap-3 border-t border-white/10 pt-3 text-sm">
                    <span>{row.province.name}</span><strong className="text-[#55D7C6]">{value(row)}</strong>
                  </div>
                ))}
              </article>
            ))}
          </div>
          <ComparisonTable title="Bilan territorial · des services à l’investissement"
            subtitle="Population et services : profils territoriaux · industrie : CEE HCP 2023–2024 · urbanisation : scénario 2030 · marchés publics : montants estimés des appels d’offres."
            headers={['Province', 'Habitants 2024', 'École à pied', 'Assainissement', 'Emplois industriels', 'Extension 2030', 'Appels d’offres / hab.']}
            rows={rows.map(({ province, profile }) => {
              const industry = industryRows.find((item) => normalizeTerritoryName(item.province) === normalizeTerritoryName(province.name));
              const scenario = scenarioForProvince(growthRows, province.id, province.name);
              const procurement = procurementStats.find(({ row }) => row.provinceId === province.id);
              return { key: province.id, cells: [
                province.name,
                formatIntegerFr(profile.population.rgph2024),
                profile.education.medianWalkAccessMin + ' min',
                formatNumberFr(profile.population.sanitationAccessPct, 1) + ' %',
                industry ? formatIntegerFr(industry.industrialJobs) : '—',
                scenario?.new_urban_ha == null ? '—' : formatNumberFr(scenario.new_urban_ha, 0) + ' ha',
                procurement ? formatIntegerFr(procurement.dhPerCapita) + ' DH' : '—',
              ] };
            })}
            minWidth={830}
          />
        </section>

        <section className="border-t border-white/10 pt-8"><div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-end"><div><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#55D7C6]">Parcours de démonstration</p><h2 className="mt-2 text-2xl font-semibold">De l’écart observé à la question de décision</h2><p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#9BAABD]">Comparer la croissance démographique, vérifier les temps d’accès, repérer la pression foncière et consulter les signaux d’activité et de prix. Chaque résultat renvoie à sa carte ou à sa fiche détaillée avec son périmètre et sa méthode.</p></div><button onClick={()=>onOpenMap('population')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#147A78] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1A918C]">Commencer l’exploration <ArrowRight size={16}/></button></div><p className="mt-5 text-xs text-[#738496]">Sources visibles dans les vues détaillées : HCP/RGPH et CEE, inventaires sectoriels, WorldPop, GHSL/Overture, CHIRPS/NDVI et indicateurs portuaires. Observation, calcul dérivé, estimation et scénario sont distingués dans chaque module.</p></section>
      </div>
    </main>
  );
}
