import React, { useMemo, useState } from 'react';
import { Anchor, ArrowRight, Compass, FlaskConical, MapPin } from 'lucide-react';
import { ProvinceId } from '../data/ttaData';
import {
  type TargetCityId,
  computeEuroPurchasingPower,
  computeFuelNowcast,
  computePublicProcurementStats,
} from '../data/costOfLivingData';
import { useEconomyPageData, type EconomyPageData } from '../data/EconomyPageDataContext';
import { formatIntegerFr, formatNumberFr, formatPercentFr } from '../utils/formatters';

interface TerritorialEconomyViewProps {
  onOpenAisMap: () => void;
  onOpenResearch: () => void;
  onOpenOverview: () => void;
}

type ProcurementRankMetric = 'dhPerCapita' | 'tendersCount';
type AisChartMode = 'annual' | 'monthly';

export const TerritorialEconomyView: React.FC<TerritorialEconomyViewProps> = ({
  onOpenAisMap,
  onOpenResearch,
  onOpenOverview,
}) => {
  const { data: pageData } = useEconomyPageData();
  const { FUEL_NOWCAST_CITIES, MRE_FX_REFERENCE, PROCUREMENT_PROVINCES, PROCUREMENT_SUMMARY, TARGET_CITIES } = pageData.costOfLivingData;
  const { TANGER_MED_AIS_VISITS, TANGER_MED_TEU_SERIES } = pageData.territorialEconomyData;
  // 1. Coût de la vie state
  const [selectedCity, setSelectedCity] = useState<TargetCityId>('tanger');
  const [pumpOverrideDh, setPumpOverrideDh] = useState<number | null>(null);
  const [euroAmount, setEuroAmount] = useState<number>(100);

  // 2. Tanger Med state
  const [selectedTeuYear, setSelectedTeuYear] = useState<number>(2025);
  const [aisMode, setAisMode] = useState<AisChartMode>('annual');
  const [selectedAisYear, setSelectedAisYear] = useState<number>(2026);

  // 3. Marchés publics state
  const [rankMetric, setRankMetric] = useState<ProcurementRankMetric>('dhPerCapita');
  const [selectedProvince, setSelectedProvince] = useState<ProvinceId>('fahs-anjra');

  // Computations: Fuel nowcast
  const activeFuelBase = FUEL_NOWCAST_CITIES[selectedCity];
  const activeFuelCity = useMemo(
    () => ({
      ...activeFuelBase,
      currPumpDh: pumpOverrideDh ?? activeFuelBase.currPumpDh,
    }),
    [activeFuelBase, pumpOverrideDh]
  );
  const activeFuelCalc = useMemo(() => computeFuelNowcast(activeFuelCity), [activeFuelCity]);

  const fuelCityCards = useMemo(
    () =>
      TARGET_CITIES.map((c) => {
        const base = FUEL_NOWCAST_CITIES[c.id];
        const data =
          c.id === selectedCity && pumpOverrideDh !== null
            ? { ...base, currPumpDh: pumpOverrideDh }
            : base;
        return {
          ...data,
          ...computeFuelNowcast(data),
        };
      }),
    [selectedCity, pumpOverrideDh]
  );

  // Computations: €100 MRE calculator
  const safeEuroAmount = Number.isFinite(euroAmount) && euroAmount >= 0 ? euroAmount : 0;
  const activeEuroCity = MRE_FX_REFERENCE.cities[selectedCity];
  const activeEuroCalc = computeEuroPurchasingPower(safeEuroAmount, activeEuroCity.ipcGeneral, MRE_FX_REFERENCE);

  // Computations: Tanger Med TEU & AIS
  const activeTeuDetail =
    TANGER_MED_TEU_SERIES.find((y) => y.year === selectedTeuYear) ??
    TANGER_MED_TEU_SERIES[TANGER_MED_TEU_SERIES.length - 1];
  const activeAisDetail =
    TANGER_MED_AIS_VISITS.find((y) => y.year === selectedAisYear) ??
    TANGER_MED_AIS_VISITS[TANGER_MED_AIS_VISITS.length - 1];

  // Computations: Public procurement ranking
  const sortedProcurement = useMemo(() => {
    const withStats = PROCUREMENT_PROVINCES.map((p) => ({
      ...p,
      ...computePublicProcurementStats(p),
    }));
    return withStats.sort((a, b) =>
      rankMetric === 'dhPerCapita'
        ? b.dhPerCapita - a.dhPerCapita
        : b.tendersCount - a.tendersCount
    );
  }, [rankMetric]);

  const maxRankValue = useMemo(
    () =>
      Math.max(
        ...sortedProcurement.map((p) =>
          rankMetric === 'dhPerCapita' ? p.dhPerCapita : p.tendersCount
        )
      ),
    [sortedProcurement, rankMetric]
  );

  const activeProcurement =
    sortedProcurement.find((p) => p.provinceId === selectedProvince) ?? sortedProcurement[0];
  const largestAmountMDh =
    (activeProcurement.estimatedAmountMDh * activeProcurement.largestProjectSharePct) / 100;
  const remainingAmountMDh = activeProcurement.estimatedAmountMDh - largestAmountMDh;
  const dhPerCapitaWithoutLargest =
    (remainingAmountMDh * 1_000_000) / activeProcurement.population;

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-10 space-y-10">
      {/* ====================================================================
          HEADER: THREE CORE JURY QUESTIONS
         ==================================================================== */}
      <section className="pb-6 border-b border-[#E2DDD2] space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-3xl">
            <div className="text-xs text-[#5C5952] font-medium">
              <span>Économie territoriale</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span>Région Tanger-Tétouan-Al Hoceïma</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span className="text-[#1A1917] font-semibold">Signaux rapides &amp; données officielles</span>
            </div>
            <h1
              className="font-serif text-3xl sm:text-4xl lg:text-[2.55rem] font-medium tracking-tight text-[#1A1917] leading-[1.13]"
              style={{ textWrap: 'balance' }}
            >
              Ménages, flux portuaires et chantiers publics en Tanger-Tétouan-Al Hoceïma.
            </h1>
            <p className="text-sm sm:text-[15px] text-[#5C5952] leading-relaxed">
              Trois éclairages reproductibles avant la publication des comptes nationaux : les prix
              des carburants et le pouvoir d&apos;achat local, l&apos;activité du complexe Tanger
              Med et la géographie des marchés publics ouverts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenOverview}
              className="px-3.5 py-2 text-xs font-medium text-[#1A1917] bg-white border border-[#E2DDD2] hover:bg-[#FAF8F4] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Indice composite IAR-TTA
            </button>
            <button
              type="button"
              onClick={onOpenAisMap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5C5E] hover:bg-[#0B4648] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Carte des territoires</span>
            </button>
          </div>
        </div>

        {/* 3 Question Jump Anchors */}
        <div className="grid grid-cols-1 md:grid-cols-3 bg-white border border-[#E2DDD2] rounded-lg divide-y md:divide-y-0 md:divide-x divide-[#E2DDD2]">
          <button
            type="button"
            onClick={() => scrollToSection('eco-cout-vie')}
            className="text-left p-4 hover:bg-[#FAF8F4] transition-colors cursor-pointer group"
          >
            <div className="text-xs font-mono text-[#0F5C5E]">01 · Coût de la vie</div>
            <div className="mt-1 font-serif text-base font-medium text-[#1A1917] group-hover:text-[#0F5C5E]">
              Qu&apos;est-ce qui change pour les ménages&nbsp;?
            </div>
            <div className="mt-1 text-xs text-[#5C5952]">
              Prix à la pompe × IPC carburants HCP et pouvoir d&apos;achat de 100&nbsp;€.
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('eco-tanger-med')}
            className="text-left p-4 hover:bg-[#FAF8F4] transition-colors cursor-pointer group"
          >
            <div className="text-xs font-mono text-[#0F5C5E]">02 · Tanger Med</div>
            <div className="mt-1 font-serif text-base font-medium text-[#1A1917] group-hover:text-[#0F5C5E]">
              Que transite-t-il par Tanger Med&nbsp;?
            </div>
            <div className="mt-1 text-xs text-[#5C5952]">
              Trafic conteneurs en EVP (2020–2025) et escales cargo AIS (2023–oct. 2026).
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToSection('eco-marches-publics')}
            className="text-left p-4 hover:bg-[#FAF8F4] transition-colors cursor-pointer group"
          >
            <div className="text-xs font-mono text-[#0F5C5E]">03 · Marchés publics ouverts</div>
            <div className="mt-1 font-serif text-base font-medium text-[#1A1917] group-hover:text-[#0F5C5E]">
              Où sont annoncés les travaux publics&nbsp;?
            </div>
            <div className="mt-1 text-xs text-[#5C5952]">
              Classement provincial par nombre d&apos;appels d&apos;offres ou montant par habitant.
            </div>
          </button>
        </div>
      </section>

      {/* ====================================================================
          SECTION 1 : COÛT DE LA VIE (FUEL NOWCAST + €100 CALCULATOR)
         ==================================================================== */}
      <section id="eco-cout-vie" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[#5C5952]">
              <span>01. Coût de la vie</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span className="font-semibold text-[#B4690E]">Estimation expérimentale</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span>Testée sur 7 variations mensuelles</span>
            </div>
            <h2 className="font-serif text-2xl font-medium text-[#1A1917] mt-1">
              Qu&apos;est-ce qui change pour les ménages&nbsp;?
            </h2>
          </div>

          {/* City Selector: Tanger | Tétouan | Al Hoceïma */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-[#5C5952]">Ville :</span>
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-lg"
              role="group"
              aria-label="Sélectionner une ville pour le coût de la vie"
            >
              {TARGET_CITIES.map((city) => {
                const isActive = selectedCity === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => {
                      setSelectedCity(city.id);
                      setPumpOverrideDh(null);
                    }}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#0F5C5E] text-white'
                        : 'text-[#5C5952] hover:text-[#1A1917]'
                    }`}
                  >
                    {city.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Main Fuel Card */}
        <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#EAE5DA]">
            <div>
              <div className="text-xs text-[#5C5952]">
                Croisement direct : relevé des prix à la pompe × IPC carburants du HCP (I4166, base 100 = 2017)
              </div>
              <h3 className="font-serif text-lg font-medium text-[#1A1917] mt-0.5">
                Indice des prix des carburants · {activeFuelCity.cityName} (novembre 2026 avant
                publication HCP)
              </h3>
            </div>
            <div className="text-xs text-[#B4690E] bg-[#FAF8F4] border border-[#E2DDD2] rounded-md px-3 py-1.5">
              Estimation expérimentale · Vérifier les intrants pompe avant diffusion publique
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 8 cols: Solid HCP + Dashed Current-Month Estimate Chart */}
            <div className="lg:col-span-8 space-y-3">
              <FuelIndexChart
                city={activeFuelCity}
                estimatedLatest={activeFuelCalc.estimatedIpc}
              />

              {/* Test Error explicitly displayed below the chart */}
              <div className="bg-[#FAF8F4] border border-[#EAE5DA] rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="text-[#1A1917]">
                  <span className="font-semibold">Erreur moyenne de test</span>{' '}
                  <span className="text-[#5C5952]">(sur 7 variations mensuelles) :</span>{' '}
                  <span className="font-mono tabular-nums">
                    1,3 pt à Tanger · 2,1 pts à Tétouan · 2,2 pts à Al Hoceïma
                  </span>
                </div>
                <span className="text-[#5C5952] font-mono tabular-nums whitespace-nowrap">
                  Sensibilité {activeFuelCity.cityName} : ×
                  {formatNumberFr(activeFuelCity.sensitivity, 2)}
                </span>
              </div>
            </div>

            {/* Right 4 cols: 3 City Summary + Live Pump Simulation */}
            <div className="lg:col-span-4 space-y-4">
              <div className="grid grid-cols-3 lg:grid-cols-1 gap-2.5">
                {fuelCityCards.map((c) => {
                  const isActive = c.cityId === selectedCity;
                  return (
                    <button
                      key={c.cityId}
                      type="button"
                      onClick={() => {
                        setSelectedCity(c.cityId);
                        setPumpOverrideDh(null);
                      }}
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FAF8F4] border-[#0F5C5E]'
                          : 'bg-white border-[#EAE5DA] hover:bg-[#FAF8F4]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1A1917]">{c.cityName}</span>
                        <span className="font-mono text-xs text-[#5C5952] tabular-nums">
                          IPC est. {formatNumberFr(c.estimatedIpc)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="font-mono text-base font-semibold text-[#B4690E]">
                          +{Math.round(c.yoyChangePct)}&nbsp;% / an
                        </span>
                        <span className="font-mono text-xs text-[#5C5952]">
                          {formatPercentFr(c.momChangePct)} / mois
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Pump Observation Demo Control */}
              <div className="bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-3.5 space-y-2.5 text-xs">
                <div className="font-medium text-[#1A1917]">
                  Observation pompe ({activeFuelCity.cityName})
                </div>
                <div className="flex items-center justify-between text-[#5C5952] tabular-nums">
                  <span>
                    {formatNumberFr(activeFuelCity.prevPumpDh)} →{' '}
                    <strong className="font-mono text-[#1A1917]">
                      {formatNumberFr(activeFuelCity.currPumpDh)} DH/L
                    </strong>
                  </span>
                  <span className="font-mono text-[#0F5C5E] font-medium">
                    {formatPercentFr(activeFuelCalc.pumpChangePct)} pompe
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#5C5952]">
                    <label htmlFor="eco-pump-slider">Ajuster le prix observé (DH/L)</label>
                    {pumpOverrideDh !== null && (
                      <button
                        type="button"
                        onClick={() => setPumpOverrideDh(null)}
                        className="text-[#0F5C5E] hover:underline cursor-pointer"
                      >
                        Réinitialiser
                      </button>
                    )}
                  </div>
                  <input
                    id="eco-pump-slider"
                    type="range"
                    min={13.5}
                    max={17.5}
                    step={0.05}
                    value={activeFuelCity.currPumpDh}
                    onChange={(e) => setPumpOverrideDh(parseFloat(e.target.value))}
                    className="w-full accent-[#0F5C5E] cursor-pointer"
                  />
                </div>

                <div className="text-[11px] text-[#5C5952] font-mono tabular-nums pt-1 border-t border-[#E2DDD2]">
                  {formatNumberFr(activeFuelCity.lastOfficialIpc)} × (1 +{' '}
                  {formatNumberFr(activeFuelCity.sensitivity, 2)} ×{' '}
                  {formatPercentFr(activeFuelCalc.pumpChangePct)}) ={' '}
                  <strong className="text-[#1A1917]">
                    {formatNumberFr(activeFuelCalc.estimatedIpc)}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Small Interactive Card under Coût de la vie: €100 Purchasing Power Calculator */}
        <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-lg p-4 sm:p-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5952]">
                <span className="font-semibold text-[#1A1917]">
                  Calculateur pouvoir d&apos;achat (100&nbsp;€)
                </span>
                <span aria-hidden="true">·</span>
                <span>Cours BAM du {MRE_FX_REFERENCE.fxDateLabel}</span>
                <span aria-hidden="true">·</span>
                <span>IPC d&apos;{MRE_FX_REFERENCE.ipcDateLabel}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <label htmlFor="eco-mre-euro" className="text-xs font-medium text-[#1A1917]">
                  Montant :
                </label>
                <div className="inline-flex items-center border border-[#D4CEC2] bg-white rounded-md px-2.5 py-1">
                  <input
                    id="eco-mre-euro"
                    type="number"
                    min={1}
                    max={100000}
                    value={euroAmount}
                    onChange={(e) => setEuroAmount(Math.max(0, Number(e.target.value)))}
                    className="w-16 font-mono text-sm font-semibold text-[#1A1917] tabular-nums focus:outline-none"
                  />
                  <span className="font-mono text-xs text-[#5C5952] ml-1">€</span>
                </div>
                {[100, 500, 1000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setEuroAmount(val)}
                    className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer tabular-nums ${
                      euroAmount === val
                        ? 'bg-[#0F5C5E] text-white border-[#0F5C5E]'
                        : 'bg-white text-[#5C5952] border-[#E2DDD2] hover:text-[#1A1917]'
                    }`}
                  >
                    {val}&nbsp;€
                  </button>
                ))}
                <span className="text-xs text-[#5C5952] font-mono tabular-nums">
                  (1&nbsp;€ = {formatNumberFr(MRE_FX_REFERENCE.rateEurMad, 3)} DH)
                </span>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs tabular-nums">
                  <span className="text-[#5C5952]">Dirhams reçus</span>
                  <span className="font-mono text-base font-semibold text-[#1A1917]">
                    {Math.round(activeEuroCalc.dirhamsReceived).toLocaleString('fr-FR')} DH
                  </span>
                </div>
                <div className="h-2.5 w-full bg-[#E2DDD2] rounded-xs overflow-hidden">
                  <div className="h-full bg-[#1A1917]" style={{ width: '100%' }} />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                  <span className="text-[#1A1917] font-medium">
                    Pouvoir d&apos;achat relatif à 2017 à {activeEuroCity.name}
                  </span>
                  <span className="font-mono text-base font-semibold text-[#0F5C5E]">
                    {Math.round(activeEuroCalc.realValue2017Dh).toLocaleString('fr-FR')} DH
                  </span>
                </div>
                <div className="h-2.5 w-full bg-[#E2DDD2] rounded-xs overflow-hidden">
                  <div
                    className="h-full bg-[#0F5C5E] transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        activeEuroCalc.dirhamsReceived > 0
                          ? (activeEuroCalc.realValue2017Dh / activeEuroCalc.dirhamsReceived) * 100
                          : 0
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-[#5C5952] tabular-nums">
                  IPC général {activeEuroCity.name} ({MRE_FX_REFERENCE.ipcDateLabel}) :{' '}
                  <span className="font-mono">{formatNumberFr(activeEuroCity.ipcGeneral)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 2 : TANGER MED (TWO SIDE-BY-SIDE CHARTS WITH DISTINCT UNITS)
         ==================================================================== */}
      <section id="eco-tanger-med" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[#5C5952]">
              <span>02. Tanger Med</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span>Deux grandeurs complémentaires aux unités distinctes</span>
            </div>
            <h2 className="font-serif text-2xl font-medium text-[#1A1917] mt-1">
              Que transite-t-il par Tanger Med&nbsp;?
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5952] mt-1">
              Les conteneurs manutentionnés (EVP) mesurent le volume officiel traité jusqu&apos;en
              2025 ; les escales cargo AIS prolongent le suivi de la fréquentation maritime
              jusqu&apos;en octobre 2026.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenAisMap}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F5C5E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Anchor className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Inspecter le trafic AIS sur la carte</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* LEFT CHART: Official Container Throughput in TEU (2020-2025) */}
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAE5DA]">
                <div>
                  <div className="text-xs text-[#5C5952]">
                    Série portuaire officielle (2020–2025) · Unité : Millions d&apos;EVP (TEU)
                  </div>
                  <h3 className="font-serif text-lg font-medium text-[#1A1917] mt-0.5">
                    Volume de conteneurs manutentionnés (EVP)
                  </h3>
                </div>
                <div className="text-right shrink-0 tabular-nums">
                  <div className="font-mono text-2xl font-semibold text-[#0F5C5E]">
                    {formatNumberFr(activeTeuDetail.teuMillions, 2)} M EVP
                  </div>
                  <div className="text-[11px] font-mono text-[#5C5952]">
                    {activeTeuDetail.year} ({formatPercentFr(activeTeuDetail.yoyPct)} / an)
                  </div>
                </div>
              </div>

              <TangerMedTeuChart
                selectedYear={selectedTeuYear}
                onSelectYear={setSelectedTeuYear}
                series={TANGER_MED_TEU_SERIES}
              />

              <div className="bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-3 text-xs text-[#5C5952]">
                <strong className="text-[#1A1917]">{activeTeuDetail.year} :</strong>{' '}
                {activeTeuDetail.note}
              </div>
            </div>

            <div className="pt-2 border-t border-[#EAE5DA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5952]">
              <span>Unité : EVP (équivalent vingt pieds)</span>
              <span>Série portuaire locale à valider avant publication finale</span>
            </div>
          </div>

          {/* RIGHT CHART: AIS-Estimated Cargo Vessel Visits (2023 - Oct 2026 partial year) */}
          <div className="bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#EAE5DA]">
                <div>
                  <div className="text-xs text-[#5C5952]">
                    Suivi satellitaire AIS (2023 – oct. 2026) · Unité : Escales cargo
                  </div>
                  <h3 className="font-serif text-lg font-medium text-[#1A1917] mt-0.5">
                    Escales de navires cargo estimées par AIS
                  </h3>
                </div>

                <div
                  className="inline-flex items-center gap-1 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-md"
                  role="group"
                  aria-label="Granularité du trafic AIS"
                >
                  <button
                    type="button"
                    onClick={() => setAisMode('annual')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      aisMode === 'annual'
                        ? 'bg-white text-[#0F5C5E]'
                        : 'text-[#5C5952] hover:text-[#1A1917]'
                    }`}
                  >
                    Annuel
                  </button>
                  <button
                    type="button"
                    onClick={() => setAisMode('monthly')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      aisMode === 'monthly'
                        ? 'bg-white text-[#0F5C5E]'
                        : 'text-[#5C5952] hover:text-[#1A1917]'
                    }`}
                  >
                    Mensuel
                  </button>
                </div>
              </div>

              <TangerMedAisChart
                mode={aisMode}
                selectedYear={selectedAisYear}
                onSelectYear={setSelectedAisYear}
                series={TANGER_MED_AIS_VISITS}
              />

              <div className="bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                <div>
                  <strong className="text-[#1A1917]">{activeAisDetail.year} :</strong>{' '}
                  <span className="font-mono font-semibold text-[#0F5C5E]">
                    {formatIntegerFr(activeAisDetail.visits)} escales
                  </span>{' '}
                  <span className="text-[#5C5952]">
                    ({formatIntegerFr(activeAisDetail.avgMonthlyVisits)} / mois en moyenne)
                  </span>
                </div>
                <span
                  className={`font-medium ${
                    activeAisDetail.isPartial ? 'text-[#B4690E]' : 'text-[#5C5952]'
                  }`}
                >
                  {activeAisDetail.periodLabel}
                </span>
              </div>
            </div>

            <div className="pt-2 border-t border-[#EAE5DA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5952]">
              <span>Unité : escales cargo (fréquentation, distinct des EVP)</span>
              <span className="text-[#B4690E] font-medium">
                2026 = année partielle (janv.–oct. · 10 mois)
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          SECTION 3 : MARCHÉS PUBLICS OUVERTS (PROVINCE RANKING + CONCENTRATION)
         ==================================================================== */}
      <section id="eco-marches-publics" className="scroll-mt-24 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[#5C5952]">
              <span>03. Marchés publics ouverts</span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span className="font-semibold text-[#1A1917]">
                Relevé du {PROCUREMENT_SUMMARY.dateLabel}
              </span>
              <span className="mx-2 text-[#B8B1A4]" aria-hidden="true">·</span>
              <span>Photo ponctuelle reproductible (avant archivage temporel)</span>
            </div>
            <h2 className="font-serif text-2xl font-medium text-[#1A1917] mt-1">
              Où sont annoncés les travaux publics&nbsp;?
            </h2>
          </div>

          {/* Ranking Metric Switch */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-[#5C5952]">Classer par :</span>
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#F2EFE8] border border-[#E2DDD2] rounded-lg"
              role="tablist"
              aria-label="Critère de classement des marchés publics"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rankMetric === 'dhPerCapita'}
                onClick={() => setRankMetric('dhPerCapita')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rankMetric === 'dhPerCapita'
                    ? 'bg-[#0F5C5E] text-white'
                    : 'text-[#5C5952] hover:text-[#1A1917]'
                }`}
              >
                Montant estimé / habitant
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rankMetric === 'tendersCount'}
                onClick={() => setRankMetric('tendersCount')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rankMetric === 'tendersCount'
                    ? 'bg-[#0F5C5E] text-white'
                    : 'text-[#5C5952] hover:text-[#1A1917]'
                }`}
              >
                Nombre d&apos;appels d&apos;offres
              </button>
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 bg-white border border-[#E2DDD2] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E2DDD2] tabular-nums">
          <div className="p-4">
            <div className="text-xs text-[#5C5952]">Appels d&apos;offres monoprovinciaux</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#1A1917]">
              {PROCUREMENT_SUMMARY.totalTenders}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[#5C5952]">Montant estimé cumulé</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#0F5C5E]">
              {formatNumberFr(PROCUREMENT_SUMMARY.totalAmountBdh, 2)} Md DH
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[#5C5952]">Moyenne régionale par habitant</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#1A1917]">
              {PROCUREMENT_SUMMARY.avgDhPerCapita} DH/hab.
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-[#5C5952]">Part des travaux publics</div>
            <div className="mt-1 font-mono text-2xl font-semibold text-[#B4690E]">
              {PROCUREMENT_SUMMARY.travauxSharePct}&nbsp;%
            </div>
          </div>
        </div>

        {/* Ranking Table + Largest-Tender Concentration Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Interactive Provincial Ranking */}
          <div className="lg:col-span-7 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EAE5DA]">
              <div>
                <h3 className="font-serif text-lg font-medium text-[#1A1917]">
                  Classement des 8 provinces ({PROCUREMENT_SUMMARY.dateLabel})
                </h3>
                <p className="text-xs text-[#5C5952] mt-0.5">
                  Cliquez sur une province (ex. Fahs-Anjra ou Larache) pour isoler le poids du plus
                  grand projet
                </p>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSelectedProvince('fahs-anjra')}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    selectedProvince === 'fahs-anjra'
                      ? 'bg-[#FAF8F4] border-[#0F5C5E] text-[#0F5C5E] font-medium'
                      : 'border-[#E2DDD2] text-[#5C5952] hover:text-[#1A1917]'
                  }`}
                >
                  Fahs-Anjra
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProvince('larache')}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    selectedProvince === 'larache'
                      ? 'bg-[#FAF8F4] border-[#0F5C5E] text-[#0F5C5E] font-medium'
                      : 'border-[#E2DDD2] text-[#5C5952] hover:text-[#1A1917]'
                  }`}
                >
                  Larache
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#EAE5DA]">
              {sortedProcurement.map((row, idx) => {
                const isSelected = row.provinceId === selectedProvince;
                const primaryValue =
                  rankMetric === 'dhPerCapita' ? row.dhPerCapita : row.tendersCount;
                const barWidthPct = (primaryValue / maxRankValue) * 100;

                return (
                  <button
                    key={row.provinceId}
                    type="button"
                    onClick={() => setSelectedProvince(row.provinceId)}
                    className={`w-full text-left py-3 px-3 -mx-3 rounded-md transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#FAF8F4]' : 'hover:bg-[#FAF8F4]/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#5C5952] w-4 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span
                          className={`font-semibold ${
                            isSelected ? 'text-[#0F5C5E]' : 'text-[#1A1917]'
                          }`}
                        >
                          {row.provinceName}
                        </span>
                        <span className="text-[#5C5952] tabular-nums">
                          · 1er appel d&apos;offres :{' '}
                          <strong
                            className={
                              row.largestProjectSharePct >= 30
                                ? 'text-[#B4690E] font-mono'
                                : 'text-[#1A1917] font-mono'
                            }
                          >
                            {row.largestProjectSharePct}&nbsp;%
                          </strong>{' '}
                          du montant
                        </span>
                      </div>

                      <div className="font-mono tabular-nums text-right">
                        {rankMetric === 'dhPerCapita' ? (
                          <>
                            <strong className="text-[#0F5C5E] text-sm">
                              {Math.round(row.dhPerCapita)} DH/hab.
                            </strong>
                            <span className="text-[#5C5952] ml-2">
                              ({row.tendersCount} AO)
                            </span>
                          </>
                        ) : (
                          <>
                            <strong className="text-[#0F5C5E] text-sm">
                              {row.tendersCount} appels d&apos;offres
                            </strong>
                            <span className="text-[#5C5952] ml-2">
                              ({Math.round(row.dhPerCapita)} DH/hab.)
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="h-2 w-full bg-[#F2EFE8] rounded-xs overflow-hidden">
                      <div
                        className={`h-full transition-all duration-200 ${
                          isSelected ? 'bg-[#0F5C5E]' : 'bg-[#6FA8A9]'
                        }`}
                        style={{ width: `${barWidthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 cols: Concentration Effect Inspector */}
          <aside className="lg:col-span-5 bg-white border border-[#E2DDD2] rounded-lg p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAE5DA]">
              <div>
                <div className="text-xs text-[#5C5952]">Concentration du montant estimé</div>
                <h3 className="font-serif text-xl font-medium text-[#1A1917] mt-0.5">
                  {activeProcurement.provinceName}
                </h3>
              </div>
              
            </div>

            <div className="grid grid-cols-2 gap-4 bg-[#FAF8F4] border border-[#EAE5DA] rounded-md p-4 tabular-nums">
              <div>
                <div className="text-[11px] text-[#5C5952]">Valeur par habitant</div>
                <div className="font-mono text-2xl font-semibold text-[#0F5C5E] mt-0.5">
                  {Math.round(activeProcurement.dhPerCapita)} DH
                </div>
                <div className="text-[11px] text-[#5C5952] mt-0.5">
                  Total : {formatNumberFr(activeProcurement.estimatedAmountMDh, 1)} MDH
                </div>
              </div>
              <div className="border-l border-[#E2DDD2] pl-4">
                <div className="text-[11px] text-[#5C5952]">Appels d&apos;offres ouverts</div>
                <div className="font-mono text-2xl font-semibold text-[#1A1917] mt-0.5">
                  {activeProcurement.tendersCount}
                </div>
                <div className="text-[11px] text-[#5C5952] mt-0.5">
                  {Math.round(activeProcurement.tendersPer100k)} pour 100&nbsp;000 hab.
                </div>
              </div>
            </div>

            {/* Largest Tender vs Remainder Breakdown */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-[#1A1917]">
                  Part du plus grand appel d&apos;offres dans la province
                </span>
                <span className="font-mono font-semibold text-[#B4690E] tabular-nums">
                  {activeProcurement.largestProjectSharePct}&nbsp;%
                </span>
              </div>

              <div className="h-4 w-full bg-[#EAE5DA] rounded-xs overflow-hidden flex">
                <div
                  className="h-full bg-[#B4690E] transition-all duration-200"
                  style={{ width: `${activeProcurement.largestProjectSharePct}%` }}
                  title={`Plus grand projet : ${activeProcurement.largestProjectSharePct} %`}
                />
                <div
                  className="h-full bg-[#0F5C5E] transition-all duration-200"
                  style={{ width: `${100 - activeProcurement.largestProjectSharePct}%` }}
                  title={`Autres appels d'offres : ${100 - activeProcurement.largestProjectSharePct} %`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C5952] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#B4690E] inline-block rounded-xs" />
                  1er projet : {formatNumberFr(largestAmountMDh, 1)} MDH
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#0F5C5E] inline-block rounded-xs" />
                  {activeProcurement.tendersCount - 1} autres AO :{' '}
                  {formatNumberFr(remainingAmountMDh, 1)} MDH
                </span>
              </div>

              {activeProcurement.largestProjectNote && (
                <div className="text-xs text-[#1A1917] font-medium">
                  Projet majeur identifié : {activeProcurement.largestProjectNote}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#EAE5DA] space-y-1.5 text-xs text-[#5C5952] tabular-nums">
              <div>
                <strong className="text-[#1A1917]">Effet sur le classement :</strong> hors du plus
                grand appel d&apos;offres, le montant estimé revient à{' '}
                <strong className="font-mono text-[#0F5C5E]">
                  {Math.round(dhPerCapitaWithoutLargest)} DH/hab.
                </strong>{' '}
                (au lieu de {Math.round(activeProcurement.dhPerCapita)} DH/hab.).
              </div>
              <div className="text-[11px]">
                Population HCP (RGPH 2024) : {formatIntegerFr(activeProcurement.population)} hab. ·
                Source : portail des marchés publics ({PROCUREMENT_SUMMARY.dateLabel}).
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* ====================================================================
          RESEARCH FOOTER LINK (KEEP EXPERIMENTAL INDICATORS IN RESEARCH)
         ==================================================================== */}
      <section className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <FlaskConical className="w-4 h-4 text-[#0F5C5E] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[#1A1917]">
              Pistes de recherche en cours de validation
            </div>
            <p className="text-xs text-[#5C5952]">
              Les indicateurs plus exploratoires (prévision Brent à M+1, jours d&apos;eau en
              réserve, rendement céréalier CHIRPS, consommation foncière GHSL, offres ANAPEC et
              crédits/dépôts BAM) restent consultables dans le cahier de recherche.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenResearch}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1A1917] bg-white border border-[#E2DDD2] hover:bg-[#F2EFE8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>Ouvrir le volet recherche (9 indicateurs)</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </section>
    </main>
  );
};

// ============================================================================
// CHART 1 : SOLID HCP FUEL INDEX + DASHED EXPERIMENTAL CURRENT-MONTH ESTIMATE
// ============================================================================
const FuelIndexChart: React.FC<{
  city: {
    cityName: string;
    monthlySeries: { label: string; hcpIpc: number | null; estimatedIpc: number }[];
  };
  estimatedLatest: number;
}> = ({ city, estimatedLatest }) => {
  const series = city.monthlySeries;
  const officialPts = series
    .map((s, i) => (s.hcpIpc !== null ? { i, label: s.label, v: s.hcpIpc } : null))
    .filter((p): p is { i: number; label: string; v: number } => p !== null);

  const lastOfficial = officialPts[officialPts.length - 1];
  const latestIdx = series.length - 1;
  const latestLabel = series[latestIdx].label;

  const w = 660;
  const h = 230;
  const pad = { top: 20, right: 24, bottom: 28, left: 42 };

  const allVals = [...officialPts.map((p) => p.v), estimatedLatest];
  const minV = Math.floor(Math.min(...allVals) - 4);
  const maxV = Math.ceil(Math.max(...allVals) + 4);
  const sx = (i: number) =>
    pad.left + (i / (series.length - 1)) * (w - pad.left - pad.right);
  const sy = (v: number) =>
    pad.top + ((maxV - v) / Math.max(1, maxV - minV)) * (h - pad.top - pad.bottom);

  const solidPath = officialPts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${sx(p.i).toFixed(1)},${sy(p.v).toFixed(1)}`)
    .join(' ');

  const dashedStepPath = `M ${sx(lastOfficial.i).toFixed(1)},${sy(lastOfficial.v).toFixed(1)} L ${sx(latestIdx).toFixed(1)},${sy(estimatedLatest).toFixed(1)}`;

  const ticks = [
    Math.round(minV + 4),
    Math.round((minV + maxV) / 2),
    Math.round(maxV - 4),
  ];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C5952]">
        <span>Unité : Indice IPC carburants (base 100 = 2017)</span>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-2 font-medium text-[#0F5C5E]">
            <span className="w-5 h-0.5 bg-[#0F5C5E] inline-block" />
            IPC officiel HCP (jusqu&apos;à oct. 2026)
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-[#B4690E]">
            <span className="w-5 border-t-2 border-dashed border-[#B4690E] inline-block" />
            Point estimé {latestLabel.toLowerCase()} (prix pompe)
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Indice des prix des carburants HCP et estimation expérimentale du mois en cours à ${city.cityName}`}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#EFECE6" />
            <text
              x={pad.left - 8}
              y={sy(tick) + 3.5}
              textAnchor="end"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
              fill="#5C5952"
            >
              {tick}
            </text>
          </g>
        ))}

        {/* Shaded nowcast zone for current unpublished month */}
        <rect
          x={sx(lastOfficial.i)}
          y={pad.top}
          width={Math.max(4, sx(latestIdx) - sx(lastOfficial.i))}
          height={h - pad.top - pad.bottom}
          fill="#F9F4EC"
        />

        {/* Solid official HCP line */}
        <path d={solidPath} fill="none" stroke="#0F5C5E" strokeWidth="2.6" strokeLinecap="round" />

        {/* Official points */}
        {officialPts.map((pt) => (
          <circle key={pt.label} cx={sx(pt.i)} cy={sy(pt.v)} r="2.8" fill="#0F5C5E">
            <title>{`${pt.label} (HCP officiel) : ${formatNumberFr(pt.v)}`}</title>
          </circle>
        ))}

        {/* Dashed current-month estimate segment + point */}
        <path
          d={dashedStepPath}
          fill="none"
          stroke="#B4690E"
          strokeWidth="2.4"
          strokeDasharray="5 4"
        />
        <circle
          cx={sx(latestIdx)}
          cy={sy(estimatedLatest)}
          r="5"
          fill="#FFFFFF"
          stroke="#B4690E"
          strokeWidth="2.5"
        >
          <title>{`${latestLabel} (Estimation expérimentale) : ${formatNumberFr(estimatedLatest)}`}</title>
        </circle>
        <text
          x={sx(latestIdx) - 6}
          y={sy(estimatedLatest) - 10}
          textAnchor="end"
          fontSize="11"
          fontWeight="600"
          fontFamily="IBM Plex Mono, monospace"
          fill="#B4690E"
        >
          {formatNumberFr(estimatedLatest)}
        </text>

        {/* X Axis Labels */}
        {[0, 3, 6, 9, lastOfficial.i, latestIdx].map((idx) => (
          <text
            key={series[idx].label}
            x={sx(idx)}
            y={h - 7}
            textAnchor="middle"
            fontSize="10"
            fontWeight={idx === latestIdx ? '600' : '400'}
            fill={idx === latestIdx ? '#B4690E' : '#5C5952'}
          >
            {series[idx].label}
          </text>
        ))}
      </svg>
    </div>
  );
};

// ============================================================================
// CHART 2A : TANGER MED OFFICIAL CONTAINER THROUGHPUT (TEU, 2020-2025)
// ============================================================================
const TangerMedTeuChart: React.FC<{
  selectedYear: number;
  onSelectYear: (yr: number) => void;
  series: EconomyPageData['territorialEconomyData']['TANGER_MED_TEU_SERIES'];
}> = ({ selectedYear, onSelectYear, series }) => {
  const w = 520;
  const h = 210;
  const pad = { top: 22, right: 16, bottom: 28, left: 44 };
  const maxVal = 12; // Millions EVP
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const sy = (v: number) => pad.top + ((maxVal - v) / maxVal) * plotH;
  const barSlot = plotW / series.length;
  const barW = Math.min(46, barSlot * 0.58);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-auto"
      role="img"
      aria-label="Trafic conteneurs officiel de Tanger Med en millions d'EVP de 2020 à 2025"
    >
      {[0, 3, 6, 9, 12].map((tick) => (
        <g key={tick}>
          <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#EFECE6" />
          <text
            x={pad.left - 8}
            y={sy(tick) + 3.5}
            textAnchor="end"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#5C5952"
          >
            {tick} M
          </text>
        </g>
      ))}

      {series.map((item, idx) => {
        const cx = pad.left + barSlot * (idx + 0.5);
        const x = cx - barW / 2;
        const y = sy(item.teuMillions);
        const barH = pad.top + plotH - y;
        const isSel = item.year === selectedYear;

        return (
          <g
            key={item.year}
            onClick={() => onSelectYear(item.year)}
            className="cursor-pointer"
          >
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={2}
              fill={isSel ? '#0F5C5E' : '#6FA8A9'}
            />
            <text
              x={cx}
              y={y - 6}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fontFamily="IBM Plex Mono, monospace"
              fill={isSel ? '#0F5C5E' : '#1A1917'}
            >
              {formatNumberFr(item.teuMillions, 2)}
            </text>
            <text
              x={cx}
              y={h - 8}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={isSel ? '600' : '400'}
              fill={isSel ? '#0F5C5E' : '#5C5952'}
            >
              {item.year}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// ============================================================================
// CHART 2B : TANGER MED AIS CARGO VESSEL VISITS (2023 - OCT 2026 PARTIAL YEAR)
// ============================================================================
const TangerMedAisChart: React.FC<{
  mode: AisChartMode;
  selectedYear: number;
  onSelectYear: (yr: number) => void;
  series: EconomyPageData['territorialEconomyData']['TANGER_MED_AIS_VISITS'];
}> = ({ mode, selectedYear, onSelectYear, series }) => {
  if (mode === 'monthly') {
    const allMonths = series.flatMap((yr) =>
      yr.monthlySeries.map((m) => ({
        label: `${m.month} ${String(yr.year).slice(-2)}`,
        year: yr.year,
        visits: m.visits,
        isPartial: yr.isPartial,
      }))
    );

    const w = 520;
    const h = 210;
    const pad = { top: 22, right: 16, bottom: 28, left: 44 };
    const minV = 550;
    const maxV = 950;
    const sx = (i: number) =>
      pad.left + (i / (allMonths.length - 1)) * (w - pad.left - pad.right);
    const sy = (v: number) =>
      pad.top + ((maxV - v) / (maxV - minV)) * (h - pad.top - pad.bottom);

    const first2026Idx = allMonths.findIndex((m) => m.year === 2026);
    const solidPts = allMonths.slice(0, first2026Idx + 1);
    const partialPts = allMonths.slice(first2026Idx);

    const solidPath = solidPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)},${sy(p.visits).toFixed(1)}`)
      .join(' ');
    const partialPath = partialPts
      .map(
        (p, i) =>
          `${i === 0 ? 'M' : 'L'} ${sx(first2026Idx + i).toFixed(1)},${sy(p.visits).toFixed(1)}`
      )
      .join(' ');

    return (
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-auto"
        role="img"
        aria-label="Escales mensuelles de navires cargo estimées par AIS de janvier 2023 à octobre 2026"
      >
        {[600, 750, 900].map((tick) => (
          <g key={tick}>
            <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#EFECE6" />
            <text
              x={pad.left - 8}
              y={sy(tick) + 3.5}
              textAnchor="end"
              fontSize="10"
              fontFamily="IBM Plex Mono, monospace"
              fill="#5C5952"
            >
              {tick}
            </text>
          </g>
        ))}

        {/* Shaded 2026 partial year band */}
        <rect
          x={sx(first2026Idx)}
          y={pad.top}
          width={w - pad.right - sx(first2026Idx)}
          height={h - pad.top - pad.bottom}
          fill="#F9F4EC"
        />
        <text
          x={(sx(first2026Idx) + (w - pad.right)) / 2}
          y={pad.top + 12}
          textAnchor="middle"
          fontSize="9.5"
          fontWeight="600"
          fill="#B4690E"
        >
          2026 (janv.–oct.)
        </text>

        <path d={solidPath} fill="none" stroke="#0F5C5E" strokeWidth="2.2" />
        <path
          d={partialPath}
          fill="none"
          stroke="#B4690E"
          strokeWidth="2.2"
          strokeDasharray="4 3"
        />

        {[0, 12, 24, first2026Idx, allMonths.length - 1].map((idx) => (
          <text
            key={allMonths[idx].label}
            x={sx(idx)}
            y={h - 8}
            textAnchor="middle"
            fontSize="10"
            fill={allMonths[idx].isPartial ? '#B4690E' : '#5C5952'}
          >
            {allMonths[idx].label}
          </text>
        ))}
      </svg>
    );
  }

  // Annual bars view (with 2026 hatched and clearly labeled partial year)
  const w = 520;
  const h = 210;
  const pad = { top: 22, right: 16, bottom: 28, left: 48 };
  const maxVal = 11000;
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;
  const sy = (v: number) => pad.top + ((maxVal - v) / maxVal) * plotH;
  const barSlot = plotW / series.length;
  const barW = Math.min(54, barSlot * 0.56);

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-auto"
      role="img"
      aria-label="Escales annuelles de navires cargo estimées par AIS de 2023 à octobre 2026"
    >
      <defs>
        <pattern
          id="ais-partial-hatch"
          width="7"
          height="7"
          patternTransform="rotate(45 0 0)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="7" height="7" fill="#FAF0E1" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="#B4690E" strokeWidth="2.2" />
        </pattern>
      </defs>

      {[0, 3000, 6000, 9000].map((tick) => (
        <g key={tick}>
          <line x1={pad.left} y1={sy(tick)} x2={w - pad.right} y2={sy(tick)} stroke="#EFECE6" />
          <text
            x={pad.left - 8}
            y={sy(tick) + 3.5}
            textAnchor="end"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
            fill="#5C5952"
          >
            {tick.toLocaleString('fr-FR')}
          </text>
        </g>
      ))}

      {series.map((item, idx) => {
        const cx = pad.left + barSlot * (idx + 0.5);
        const x = cx - barW / 2;
        const y = sy(item.visits);
        const barH = pad.top + plotH - y;
        const isSel = item.year === selectedYear;

        return (
          <g
            key={item.year}
            onClick={() => onSelectYear(item.year)}
            className="cursor-pointer"
          >
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={2}
              fill={
                item.isPartial
                  ? 'url(#ais-partial-hatch)'
                  : isSel
                  ? '#0F5C5E'
                  : '#6FA8A9'
              }
              stroke={item.isPartial ? '#B4690E' : isSel ? '#0B4648' : 'none'}
              strokeWidth={item.isPartial ? 1.8 : 1}
              strokeDasharray={item.isPartial ? '4 3' : undefined}
            />
            <text
              x={cx}
              y={y - 6}
              textAnchor="middle"
              fontSize="10"
              fontWeight="600"
              fontFamily="IBM Plex Mono, monospace"
              fill={item.isPartial ? '#B4690E' : '#1A1917'}
            >
              {formatIntegerFr(item.visits)}
            </text>
            <text
              x={cx}
              y={h - 8}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight={isSel ? '600' : '400'}
              fill={item.isPartial ? '#B4690E' : isSel ? '#0F5C5E' : '#5C5952'}
            >
              {item.isPartial ? '2026 (oct.)*' : item.year}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
